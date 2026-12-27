/**
 * 基于思源原生 Dialog 的主交互工作台弹窗。
 * 支持包趋势图与开发者卡片实时切换、全参数即时调整、视觉选项零网络重绘、复制 JSON URL 与保存为默认设置。
 */
import {Dialog, getFrontend, platformUtils, showMessage, type Plugin} from "siyuan";
import {
    BazaarApiError,
    buildChartDataUrl,
    buildDeveloperDataUrl,
    fetchChartData,
    fetchDeveloperData,
} from "./api";
import {renderChartView} from "./chart-renderer";
import {renderDeveloperView} from "./developer-renderer";
import {createSiYuanIcon, el, resolveUiLanguage} from "./format";
import {logError} from "./logger";
import {
    ALL_DEVELOPER_HIDE_KEYS,
    ALL_DEVELOPER_LAYOUTS,
    ALL_DEVELOPER_SORTS,
    ALL_LANGUAGES,
    ALL_METRICS,
    ALL_PACKAGE_TYPES,
    ALL_RANGES,
    normalizeOwnerTarget,
    normalizeRepoTarget,
    normalizeSettings,
    saveSettings,
} from "./settings";
import type {
    ApiLanguage,
    ChartDataResponse,
    ChartRange,
    DeveloperDataResponse,
    DeveloperHideKey,
    DeveloperLayout,
    DeveloperSort,
    I18nDict,
    Metric,
    PackageType,
    PluginSettings,
    ViewMode,
} from "./types";

export interface StatsPanelController {
    open: (override?: {view?: ViewMode; repo?: string; owner?: string;}) => void;
    syncFromSettings: (next: PluginSettings) => void;
    close: () => void;
}

async function copyTextSafe(text: string): Promise<boolean> {
    try {
        if (typeof platformUtils?.writeText === "function") {
            platformUtils.writeText(text);
            return true;
        }
    } catch {
        // 回退到浏览器剪贴板 API
    }
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch {
        // 回退到临时 textarea
    }
    try {
        const area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(area);
        return ok;
    } catch {
        return false;
    }
}

function isMobileFrontend(): boolean {
    const frontend = getFrontend();
    return frontend === "mobile" || frontend === "browser-mobile";
}

function createIconButton(
    iconId: string,
    title: string,
    text = "",
    extraClass = "b3-button--text sbs-demo-tool-btn",
): HTMLButtonElement {
    const btn = el("button", `b3-button ${extraClass} sbs-demo-btn-sm`);
    btn.type = "button";
    btn.title = title;
    btn.setAttribute("aria-label", title);
    btn.appendChild(createSiYuanIcon(iconId, "sbs-demo-btn-icon"));
    if (text) {
        btn.appendChild(el("span", "", text));
    }
    return btn;
}

/** 创建主统计弹窗控制器，确保单实例复用与卸载幂等清理。 */
export function createStatsPanel(options: {
    plugin: Plugin;
    i18n: I18nDict;
    getSettings: () => PluginSettings;
    onSettingsSaved: (next: PluginSettings) => void;
    onOpenSettings: () => void;
}): StatsPanelController {
    let dialog: Dialog | null = null;
    let disposeContent: (() => void) | null = null;
    let state: PluginSettings = normalizeSettings(options.getSettings());
    let activeView: ViewMode = state.defaultView;
    let paramsExpanded = false;
    let requestSeq = 0;

    let lastChart: {data: ChartDataResponse; fromCache: boolean; elapsedMs: number; url: string;} | null = null;
    let lastDeveloper: {data: DeveloperDataResponse; fromCache: boolean; elapsedMs: number; url: string;} | null = null;

    let refs: {
        chartTabBtn: HTMLButtonElement;
        devTabBtn: HTMLButtonElement;
        targetInput: HTMLInputElement;
        paramsToggleBtn: HTMLButtonElement;
        paramsDrawer: HTMLElement;
        contentHost: HTMLElement;
    } | null = null;

    const cleanupContent = (): void => {
        if (disposeContent) {
            const fn = disposeContent;
            disposeContent = null;
            fn();
        }
    };

    const getEffectiveLang = (): "zh" | "en" => resolveUiLanguage(state.lang, window.siyuan?.config?.lang);

    const currentApiUrl = (): string => {
        if (activeView === "chart") {
            return buildChartDataUrl({
                apiBaseUrl: state.apiBaseUrl,
                repo: state.chartRepo,
                metrics: state.chartMetrics,
                range: state.chartRange,
                start: state.chartStart,
                end: state.chartEnd,
                lang: state.lang,
            });
        }
        return buildDeveloperDataUrl({
            apiBaseUrl: state.apiBaseUrl,
            owner: state.developerOwner,
            types: state.developerTypes,
            sort: state.developerSort,
            limit: state.developerLimit,
            lang: state.lang,
        });
    };

    const updateToolbarState = (): void => {
        if (!refs) {
            return;
        }
        const {i18n} = options;
        refs.chartTabBtn.classList.toggle("sbs-demo-seg-btn--active", activeView === "chart");
        refs.devTabBtn.classList.toggle("sbs-demo-seg-btn--active", activeView === "developer");
        refs.targetInput.placeholder = activeView === "chart"
            ? (i18n.repoPlaceholder || "owner/repo")
            : (i18n.ownerPlaceholder || "owner");
        refs.targetInput.value = activeView === "chart" ? state.chartRepo : state.developerOwner;
        refs.paramsToggleBtn.classList.toggle("sbs-demo-btn--active", paramsExpanded);
        refs.paramsDrawer.style.display = paramsExpanded ? "" : "none";
    };

    const renderLoading = (): void => {
        if (!refs) {
            return;
        }
        cleanupContent();
        const box = el("div", "sbs-demo-state sbs-demo-loading");
        box.appendChild(createSiYuanIcon("iconRefresh", "sbs-demo-spin"));
        box.appendChild(el("div", "sbs-demo-state-text", options.i18n.loading || "Loading..."));
        refs.contentHost.replaceChildren(box);
    };

    const renderError = (error: unknown): void => {
        if (!refs) {
            return;
        }
        cleanupContent();
        const {i18n} = options;
        const uiLang = getEffectiveLang();
        const card = el("div", "sbs-demo-card sbs-demo-error-card");
        const head = el("div", "sbs-demo-error-head");
        head.appendChild(el("strong", "sbs-demo-error-title", i18n.errorTitle || "Failed to load data"));

        let message = error instanceof Error ? error.message : String(error);
        let hint = "";
        let url = "";
        if (error instanceof BazaarApiError) {
            if (error.status > 0) {
                head.appendChild(el("span", "sbs-demo-badge sbs-demo-badge--error", `${i18n.errorStatus || "HTTP"} ${error.status}`));
            }
            head.appendChild(el("span", "sbs-demo-badge", `${i18n.errorCode || "Code"}: ${error.code}`));
            const loc = error.localized?.[uiLang];
            if (loc) {
                message = loc.message || message;
                hint = loc.hint || error.hint;
            } else {
                hint = error.hint;
            }
            url = error.url;
        }
        card.appendChild(head);
        card.appendChild(el("p", "sbs-demo-error-msg", message));
        if (hint) {
            card.appendChild(el("p", "sbs-demo-error-hint", hint));
        }
        if (url) {
            card.appendChild(el("code", "sbs-demo-code sbs-demo-error-url", url));
        }
        const retryBtn = createIconButton("iconRefresh", i18n.retry || "Retry", i18n.retry || "Retry", "sbs-demo-btn-primary");
        retryBtn.addEventListener("click", () => {
            void loadCurrentView(true);
        });
        card.appendChild(retryBtn);
        refs.contentHost.replaceChildren(card);
    };

    /** 仅使用当前已缓存的响应对象重新绘制界面（用于视觉参数实时无闪烁调整）。 */
    const renderFromMemory = (): boolean => {
        if (!refs) {
            return false;
        }
        const {i18n} = options;
        const uiLang = getEffectiveLang();

        if (activeView === "chart" && lastChart) {
            cleanupContent();
            const rendered = renderChartView(lastChart.data, {
                height: state.chartHeight,
                showTitle: state.chartShowTitle,
                showLegend: state.chartShowLegend,
                showGrid: state.chartShowGrid,
                showArea: state.chartShowArea,
                showUpdated: state.chartShowUpdated,
                showDelta: state.chartShowDelta,
                showDistribution: state.chartShowDistribution,
                lang: uiLang,
                fromCache: lastChart.fromCache,
                elapsedMs: lastChart.elapsedMs,
                onSelectDeveloper: (owner) => {
                    state.developerOwner = normalizeOwnerTarget(owner, state.developerOwner);
                    activeView = "developer";
                    updateToolbarState();
                    rebuildParamsDrawer();
                    void loadCurrentView(false);
                },
            }, i18n);
            disposeContent = rendered.dispose;
            refs.contentHost.replaceChildren(rendered.element);
            return true;
        }

        if (activeView === "developer" && lastDeveloper) {
            cleanupContent();
            const rendered = renderDeveloperView(lastDeveloper.data, {
                layout: state.developerLayout,
                customName: state.developerCustomName,
                showIcons: state.developerShowIcons,
                hide: state.developerHide,
                lang: uiLang,
                fromCache: lastDeveloper.fromCache,
                elapsedMs: lastDeveloper.elapsedMs,
                onSelectPackage: (repo) => {
                    state.chartRepo = normalizeRepoTarget(repo, state.chartRepo);
                    activeView = "chart";
                    updateToolbarState();
                    rebuildParamsDrawer();
                    void loadCurrentView(false);
                },
            }, i18n);
            disposeContent = rendered.dispose;
            refs.contentHost.replaceChildren(rendered.element);
            return true;
        }
        return false;
    };

    const loadCurrentView = async (forceRefresh: boolean): Promise<void> => {
        if (!refs) {
            return;
        }
        const seq = ++requestSeq;
        renderLoading();
        const acceptLanguage = getEffectiveLang();

        try {
            if (activeView === "chart") {
                const res = await fetchChartData({
                    apiBaseUrl: state.apiBaseUrl,
                    repo: state.chartRepo,
                    metrics: state.chartMetrics,
                    range: state.chartRange,
                    start: state.chartStart,
                    end: state.chartEnd,
                    lang: state.lang,
                }, {
                    timeoutMs: state.requestTimeoutMs,
                    cacheTtlSec: state.cacheTtlSec,
                    forceRefresh,
                    acceptLanguage,
                });
                if (seq !== requestSeq || !refs) {
                    return;
                }
                lastChart = res;
                renderFromMemory();
            } else {
                const res = await fetchDeveloperData({
                    apiBaseUrl: state.apiBaseUrl,
                    owner: state.developerOwner,
                    types: state.developerTypes,
                    sort: state.developerSort,
                    limit: state.developerLimit,
                    lang: state.lang,
                }, {
                    timeoutMs: state.requestTimeoutMs,
                    cacheTtlSec: state.cacheTtlSec,
                    forceRefresh,
                    acceptLanguage,
                });
                if (seq !== requestSeq || !refs) {
                    return;
                }
                lastDeveloper = res;
                renderFromMemory();
            }
        } catch (error) {
            if (seq !== requestSeq || !refs) {
                return;
            }
            renderError(error);
        }
    };

    /** 构建可折叠的实时全参数控制栏。 */
    const rebuildParamsDrawer = (): void => {
        if (!refs) {
            return;
        }
        const {i18n} = options;
        const drawer = refs.paramsDrawer;
        drawer.replaceChildren();

        const grid = el("div", "sbs-demo-params-grid");

        if (activeView === "chart") {
            // 1. 指标多选
            const metricField = el("div", "sbs-demo-param-field sbs-demo-param-field--wide");
            metricField.appendChild(el("span", "sbs-demo-param-label", i18n.paramMetrics || "Metrics"));
            const metricRow = el("div", "sbs-demo-chip-row");
            for (const metric of ALL_METRICS) {
                const labelText = metric === "downloads"
                    ? (i18n.metricDownloads || "Downloads")
                    : metric === "rating"
                        ? (i18n.metricRating || "Avg Rating")
                        : (i18n.metricRatings || "Rating Count");
                const chip = el("label", "sbs-demo-check-chip");
                const cb = document.createElement("input");
                cb.type = "checkbox";
                cb.checked = state.chartMetrics.includes(metric);
                cb.addEventListener("change", () => {
                    const next = new Set<Metric>(state.chartMetrics);
                    if (cb.checked) {
                        next.add(metric);
                    } else if (next.size > 1) {
                        next.delete(metric);
                    } else {
                        cb.checked = true;
                        return;
                    }
                    state.chartMetrics = ALL_METRICS.filter((m) => next.has(m));
                    void loadCurrentView(false);
                });
                chip.appendChild(cb);
                chip.appendChild(el("span", "", labelText));
                metricRow.appendChild(chip);
            }
            metricField.appendChild(metricRow);
            grid.appendChild(metricField);

            // 2. 时间范围
            const rangeField = el("div", "sbs-demo-param-field");
            rangeField.appendChild(el("span", "sbs-demo-param-label", i18n.paramRange || "Range"));
            const rangeSelect = document.createElement("select");
            rangeSelect.className = "b3-select";
            const rangeLabels: Record<ChartRange, string> = {
                "30d": i18n.range30d || "30 days",
                "90d": i18n.range90d || "90 days",
                "1y": i18n.range1y || "1 year",
                all: i18n.rangeAll || "All time",
                custom: i18n.rangeCustom || "Custom",
            };
            for (const r of ALL_RANGES) {
                const opt = document.createElement("option");
                opt.value = r;
                opt.textContent = rangeLabels[r];
                opt.selected = state.chartRange === r;
                rangeSelect.appendChild(opt);
            }
            rangeSelect.addEventListener("change", () => {
                state.chartRange = rangeSelect.value as ChartRange;
                rebuildParamsDrawer();
                void loadCurrentView(false);
            });
            rangeField.appendChild(rangeSelect);
            grid.appendChild(rangeField);

            // 3. 语言
            grid.appendChild(buildLangField(i18n));

            // 4. 图表高度滑块（纯渲染参数，不重拉网络）
            const heightField = el("div", "sbs-demo-param-field");
            const heightHead = el("div", "sbs-demo-param-label-row");
            heightHead.appendChild(el("span", "sbs-demo-param-label", i18n.paramChartHeight || "Chart height"));
            const heightVal = el("span", "sbs-demo-muted", `${state.chartHeight}px`);
            heightHead.appendChild(heightVal);
            heightField.appendChild(heightHead);
            const slider = document.createElement("input");
            slider.type = "range";
            slider.className = "b3-slider";
            slider.min = "200";
            slider.max = "640";
            slider.step = "20";
            slider.value = String(state.chartHeight);
            slider.addEventListener("input", () => {
                state.chartHeight = Number(slider.value);
                heightVal.textContent = `${state.chartHeight}px`;
                renderFromMemory();
            });
            heightField.appendChild(slider);
            grid.appendChild(heightField);

            // 5. 自定义起止日期
            if (state.chartRange === "custom") {
                const startField = el("div", "sbs-demo-param-field");
                startField.appendChild(el("span", "sbs-demo-param-label", i18n.paramStart || "Start date"));
                const startInput = document.createElement("input");
                startInput.type = "date";
                startInput.className = "b3-text-field";
                startInput.value = state.chartStart;
                startInput.addEventListener("change", () => {
                    state.chartStart = startInput.value;
                    void loadCurrentView(false);
                });
                startField.appendChild(startInput);
                grid.appendChild(startField);

                const endField = el("div", "sbs-demo-param-field");
                endField.appendChild(el("span", "sbs-demo-param-label", i18n.paramEnd || "End date"));
                const endInput = document.createElement("input");
                endInput.type = "date";
                endInput.className = "b3-text-field";
                endInput.value = state.chartEnd;
                endInput.addEventListener("change", () => {
                    state.chartEnd = endInput.value;
                    void loadCurrentView(false);
                });
                endField.appendChild(endInput);
                grid.appendChild(endField);
            }

            // 6. 显示开关组（纯渲染参数，即时生效）
            const optField = el("div", "sbs-demo-param-field sbs-demo-param-field--full");
            optField.appendChild(el("span", "sbs-demo-param-label", i18n.paramDisplay || "Display options"));
            const optRow = el("div", "sbs-demo-chip-row");
            const chartToggles: Array<{
                label: string;
                get: () => boolean;
                set: (v: boolean) => void;
            }> = [
                {label: i18n.optTitle || "Title", get: () => state.chartShowTitle, set: (v) => { state.chartShowTitle = v; }},
                {label: i18n.optLegend || "Legend", get: () => state.chartShowLegend, set: (v) => { state.chartShowLegend = v; }},
                {label: i18n.optGrid || "Grid", get: () => state.chartShowGrid, set: (v) => { state.chartShowGrid = v; }},
                {label: i18n.optArea || "Area fill", get: () => state.chartShowArea, set: (v) => { state.chartShowArea = v; }},
                {label: i18n.optUpdated || "Updated", get: () => state.chartShowUpdated, set: (v) => { state.chartShowUpdated = v; }},
                {label: i18n.optDelta || "24h delta", get: () => state.chartShowDelta, set: (v) => { state.chartShowDelta = v; }},
                {label: i18n.optDistribution || "5-star bars", get: () => state.chartShowDistribution, set: (v) => { state.chartShowDistribution = v; }},
            ];
            for (const item of chartToggles) {
                const chip = el("label", "sbs-demo-check-chip");
                const cb = document.createElement("input");
                cb.type = "checkbox";
                cb.checked = item.get();
                cb.addEventListener("change", () => {
                    item.set(cb.checked);
                    renderFromMemory();
                });
                chip.appendChild(cb);
                chip.appendChild(el("span", "", item.label));
                optRow.appendChild(chip);
            }
            optField.appendChild(optRow);
            grid.appendChild(optField);
        } else {
            // 开发者卡片参数
            // 1. 类型多选
            const typeField = el("div", "sbs-demo-param-field sbs-demo-param-field--full");
            const typeHead = el("div", "sbs-demo-param-label-row");
            typeHead.appendChild(el("span", "sbs-demo-param-label", i18n.paramTypes || "Package types"));
            typeHead.appendChild(el("span", "sbs-demo-muted", i18n.typeAllHint || "Empty = all"));
            typeField.appendChild(typeHead);
            const typeRow = el("div", "sbs-demo-chip-row");
            const typeLabels: Record<PackageType, string> = {
                plugins: i18n.typePlugins || "Plugins",
                themes: i18n.typeThemes || "Themes",
                widgets: i18n.typeWidgets || "Widgets",
                icons: i18n.typeIcons || "Icons",
                templates: i18n.typeTemplates || "Templates",
            };
            for (const t of ALL_PACKAGE_TYPES) {
                const chip = el("label", "sbs-demo-check-chip");
                const cb = document.createElement("input");
                cb.type = "checkbox";
                cb.checked = state.developerTypes.includes(t);
                cb.addEventListener("change", () => {
                    const next = new Set<PackageType>(state.developerTypes);
                    if (cb.checked) {
                        next.add(t);
                    } else {
                        next.delete(t);
                    }
                    state.developerTypes = ALL_PACKAGE_TYPES.filter((item) => next.has(item));
                    void loadCurrentView(false);
                });
                chip.appendChild(cb);
                chip.appendChild(el("span", "", typeLabels[t]));
                typeRow.appendChild(chip);
            }
            typeField.appendChild(typeRow);
            grid.appendChild(typeField);

            // 2. 排序
            const sortField = el("div", "sbs-demo-param-field");
            sortField.appendChild(el("span", "sbs-demo-param-label", i18n.paramSort || "Sort by"));
            const sortSelect = document.createElement("select");
            sortSelect.className = "b3-select";
            const sortLabels: Record<DeveloperSort, string> = {
                downloads: i18n.sortDownloads || "Downloads",
                rating: i18n.sortRating || "Average rating",
                ratings: i18n.sortRatings || "Rating count",
                delta24h: i18n.sortDelta24h || "24h downloads",
                updated: i18n.sortUpdated || "Recently updated",
                name: i18n.sortName || "Name",
            };
            for (const s of ALL_DEVELOPER_SORTS) {
                const opt = document.createElement("option");
                opt.value = s;
                opt.textContent = sortLabels[s];
                opt.selected = state.developerSort === s;
                sortSelect.appendChild(opt);
            }
            sortSelect.addEventListener("change", () => {
                state.developerSort = sortSelect.value as DeveloperSort;
                void loadCurrentView(false);
            });
            sortField.appendChild(sortSelect);
            grid.appendChild(sortField);

            // 3. 返回上限
            const limitField = el("div", "sbs-demo-param-field");
            const limitHead = el("div", "sbs-demo-param-label-row");
            limitHead.appendChild(el("span", "sbs-demo-param-label", i18n.paramLimit || "Limit"));
            limitHead.appendChild(el("span", "sbs-demo-muted", i18n.limitAll || "0 = all"));
            limitField.appendChild(limitHead);
            const limitInput = document.createElement("input");
            limitInput.type = "number";
            limitInput.className = "b3-text-field";
            limitInput.min = "0";
            limitInput.max = "100";
            limitInput.value = String(state.developerLimit);
            limitInput.addEventListener("change", () => {
                const n = Number(limitInput.value);
                state.developerLimit = Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 0;
                limitInput.value = String(state.developerLimit);
                void loadCurrentView(false);
            });
            limitField.appendChild(limitInput);
            grid.appendChild(limitField);

            // 4. 布局模式（纯渲染参数）
            const layoutField = el("div", "sbs-demo-param-field");
            layoutField.appendChild(el("span", "sbs-demo-param-label", i18n.paramLayout || "Layout"));
            const layoutSelect = document.createElement("select");
            layoutSelect.className = "b3-select";
            for (const l of ALL_DEVELOPER_LAYOUTS) {
                const opt = document.createElement("option");
                opt.value = l;
                opt.textContent = l === "compact" ? (i18n.layoutCompact || "Compact") : (i18n.layoutFull || "Full");
                opt.selected = state.developerLayout === l;
                layoutSelect.appendChild(opt);
            }
            layoutSelect.addEventListener("change", () => {
                state.developerLayout = layoutSelect.value as DeveloperLayout;
                renderFromMemory();
            });
            layoutField.appendChild(layoutSelect);
            grid.appendChild(layoutField);

            // 5. 语言
            grid.appendChild(buildLangField(i18n));

            // 6. 自定义显示名称（纯渲染参数）
            const nameField = el("div", "sbs-demo-param-field sbs-demo-param-field--wide");
            nameField.appendChild(el("span", "sbs-demo-param-label", i18n.paramCustomName || "Custom display name"));
            const nameInput = document.createElement("input");
            nameInput.type = "text";
            nameInput.className = "b3-text-field";
            nameInput.maxLength = 60;
            nameInput.placeholder = i18n.customNamePlaceholder || "";
            nameInput.value = state.developerCustomName;
            nameInput.addEventListener("input", () => {
                state.developerCustomName = nameInput.value;
                renderFromMemory();
            });
            nameField.appendChild(nameInput);
            grid.appendChild(nameField);

            // 7. 显示包图标（纯渲染参数）
            const iconsField = el("div", "sbs-demo-param-field");
            iconsField.appendChild(el("span", "sbs-demo-param-label", i18n.paramShowIcons || "Package icons"));
            const iconSwitch = document.createElement("input");
            iconSwitch.type = "checkbox";
            iconSwitch.className = "b3-switch";
            iconSwitch.checked = state.developerShowIcons;
            iconSwitch.addEventListener("change", () => {
                state.developerShowIcons = iconSwitch.checked;
                renderFromMemory();
            });
            iconsField.appendChild(iconSwitch);
            grid.appendChild(iconsField);

            // 8. 隐藏板块（纯渲染参数）
            const hideField = el("div", "sbs-demo-param-field sbs-demo-param-field--full");
            hideField.appendChild(el("span", "sbs-demo-param-label", i18n.paramHideSections || "Hide sections"));
            const hideRow = el("div", "sbs-demo-chip-row");
            const hideLabels: Record<DeveloperHideKey, string> = {
                avatar: i18n.hideAvatar || "Avatar",
                rating: i18n.hideRating || "Rating",
                delta: i18n.hideDelta || "24h delta",
                types: i18n.hideTypes || "Categories",
                packages: i18n.hidePackages || "Package list",
                sparklines: i18n.hideSparklines || "Sparklines",
                title: i18n.hideTitle || "Header title",
                updated: i18n.hideUpdated || "Updated footer",
            };
            for (const key of ALL_DEVELOPER_HIDE_KEYS) {
                const chip = el("label", "sbs-demo-check-chip");
                const cb = document.createElement("input");
                cb.type = "checkbox";
                cb.checked = state.developerHide.includes(key);
                cb.addEventListener("change", () => {
                    const next = new Set<DeveloperHideKey>(state.developerHide);
                    if (cb.checked) {
                        next.add(key);
                    } else {
                        next.delete(key);
                    }
                    state.developerHide = ALL_DEVELOPER_HIDE_KEYS.filter((k) => next.has(k));
                    renderFromMemory();
                });
                chip.appendChild(cb);
                chip.appendChild(el("span", "", hideLabels[key]));
                hideRow.appendChild(chip);
            }
            hideField.appendChild(hideRow);
            grid.appendChild(hideField);
        }

        drawer.appendChild(grid);

        // 参数栏底部操作：保存为默认 / 恢复默认
        const footer = el("div", "sbs-demo-params-footer");
        const saveBtn = el("button", "b3-button sbs-demo-btn-sm sbs-demo-btn-primary", i18n.saveAsDefault || "Save as Default");
        saveBtn.type = "button";
        saveBtn.addEventListener("click", () => {
            const candidate = normalizeSettings({...state, defaultView: activeView});
            void saveSettings(options.plugin, candidate).then((saved) => {
                state = normalizeSettings(saved);
                options.onSettingsSaved(saved);
                showMessage(i18n.savedAsDefault || "Saved as default", 2500, "info");
            }).catch((error) => {
                logError("保存默认参数失败", error);
                showMessage(`${i18n.saveFailed || "Failed to save"}: ${error instanceof Error ? error.message : String(error)}`, 5000, "error");
            });
        });

        const resetBtn = el("button", "b3-button b3-button--text sbs-demo-btn-sm sbs-demo-soft-btn", i18n.resetParams || "Reset");
        resetBtn.type = "button";
        resetBtn.addEventListener("click", () => {
            state = normalizeSettings(options.getSettings());
            updateToolbarState();
            rebuildParamsDrawer();
            void loadCurrentView(false);
        });
        footer.appendChild(resetBtn);
        footer.appendChild(saveBtn);
        drawer.appendChild(footer);
    };

    const buildLangField = (i18n: I18nDict): HTMLElement => {
        const field = el("div", "sbs-demo-param-field");
        field.appendChild(el("span", "sbs-demo-param-label", i18n.paramLang || "Language"));
        const select = document.createElement("select");
        select.className = "b3-select";
        const labels: Record<ApiLanguage, string> = {
            auto: i18n.langAuto || "Auto",
            zh: i18n.langZh || "中文",
            en: i18n.langEn || "English",
        };
        for (const l of ALL_LANGUAGES) {
            const opt = document.createElement("option");
            opt.value = l;
            opt.textContent = labels[l];
            opt.selected = state.lang === l;
            select.appendChild(opt);
        }
        select.addEventListener("change", () => {
            state.lang = select.value as ApiLanguage;
            void loadCurrentView(false);
        });
        field.appendChild(select);
        return field;
    };

    const commitTargetInput = (forceRefresh: boolean): void => {
        if (!refs) {
            return;
        }
        const raw = refs.targetInput.value.trim();
        if (activeView === "chart") {
            state.chartRepo = normalizeRepoTarget(raw, raw);
            refs.targetInput.value = state.chartRepo;
        } else {
            state.developerOwner = normalizeOwnerTarget(raw, raw);
            refs.targetInput.value = state.developerOwner;
        }
        void loadCurrentView(forceRefresh);
    };

    const close = (): void => {
        if (dialog) {
            const target = dialog;
            dialog = null;
            refs = null;
            cleanupContent();
            target.destroy();
        }
    };

    const open = (override?: {view?: ViewMode; repo?: string; owner?: string;}): void => {
        state = normalizeSettings(options.getSettings());
        activeView = override?.view ?? state.defaultView;
        if (override?.repo) {
            state.chartRepo = normalizeRepoTarget(override.repo, state.chartRepo);
        }
        if (override?.owner) {
            state.developerOwner = normalizeOwnerTarget(override.owner, state.developerOwner);
        }

        if (dialog && refs) {
            updateToolbarState();
            rebuildParamsDrawer();
            void loadCurrentView(false);
            return;
        }

        const {i18n} = options;
        const mobile = isMobileFrontend();
        dialog = new Dialog({
            title: i18n.pluginTitle || "Bazaar Stats Demo",
            content: `<div class="sbs-demo-dialog-root"></div>`,
            width: mobile ? "94vw" : "960px",
            height: mobile ? "86vh" : "82vh",
            containerClassName: "sbs-demo-dialog-container",
            destroyCallback: () => {
                requestSeq++;
                cleanupContent();
                dialog = null;
                refs = null;
            },
        });

        const root = dialog.element.querySelector<HTMLElement>(".sbs-demo-dialog-root");
        if (!root) {
            return;
        }

        // 顶栏：视图切换 + 目标输入框 + 操作按钮
        const toolbar = el("div", "sbs-demo-toolbar");

        const seg = el("div", "sbs-demo-segmented");
        const chartTabBtn = el("button", "sbs-demo-seg-btn", i18n.tabChart || "Package Chart");
        chartTabBtn.type = "button";
        const devTabBtn = el("button", "sbs-demo-seg-btn", i18n.tabDeveloper || "Developer Card");
        devTabBtn.type = "button";
        seg.appendChild(chartTabBtn);
        seg.appendChild(devTabBtn);
        toolbar.appendChild(seg);

        const targetForm = el("div", "sbs-demo-target-form");
        const targetInput = document.createElement("input");
        targetInput.type = "text";
        targetInput.className = "b3-text-field sbs-demo-target-input";
        targetForm.appendChild(targetInput);

        const queryBtn = createIconButton("iconSearch", i18n.query || "Load", mobile ? "" : (i18n.query || "Load"), "sbs-demo-btn-primary");
        targetForm.appendChild(queryBtn);
        toolbar.appendChild(targetForm);

        const actionGroup = el("div", "sbs-demo-toolbar-actions");
        const refreshBtn = createIconButton("iconRefresh", i18n.refresh || "Refresh", "", "b3-button--text sbs-demo-tool-btn sbs-demo-tool-btn--icon");
        const paramsToggleBtn = createIconButton("iconFilter", i18n.toggleParams || "Parameters", mobile ? "" : (i18n.toggleParams || "Parameters"), "b3-button--text sbs-demo-tool-btn");
        const copyUrlBtn = createIconButton("iconCopy", i18n.copyApiUrl || "Copy JSON URL", "", "b3-button--text sbs-demo-tool-btn sbs-demo-tool-btn--icon");
        const settingsBtn = createIconButton("iconSettings", i18n.openSettings || "Settings", "", "b3-button--text sbs-demo-tool-btn sbs-demo-tool-btn--icon");
        actionGroup.appendChild(refreshBtn);
        actionGroup.appendChild(paramsToggleBtn);
        actionGroup.appendChild(copyUrlBtn);
        actionGroup.appendChild(settingsBtn);
        toolbar.appendChild(actionGroup);

        const paramsDrawer = el("div", "sbs-demo-params-drawer");
        const contentHost = el("div", "sbs-demo-content");

        root.appendChild(toolbar);
        root.appendChild(paramsDrawer);
        root.appendChild(contentHost);

        refs = {
            chartTabBtn,
            devTabBtn,
            targetInput,
            paramsToggleBtn,
            paramsDrawer,
            contentHost,
        };

        // 绑定事件
        chartTabBtn.addEventListener("click", () => {
            if (activeView === "chart") return;
            activeView = "chart";
            updateToolbarState();
            rebuildParamsDrawer();
            void loadCurrentView(false);
        });
        devTabBtn.addEventListener("click", () => {
            if (activeView === "developer") return;
            activeView = "developer";
            updateToolbarState();
            rebuildParamsDrawer();
            void loadCurrentView(false);
        });
        queryBtn.addEventListener("click", () => commitTargetInput(false));
        targetInput.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
                event.preventDefault();
                commitTargetInput(false);
            }
        });
        refreshBtn.addEventListener("click", () => commitTargetInput(true));
        paramsToggleBtn.addEventListener("click", () => {
            paramsExpanded = !paramsExpanded;
            updateToolbarState();
        });
        copyUrlBtn.addEventListener("click", () => {
            try {
                const url = currentApiUrl();
                void copyTextSafe(url).then((ok) => {
                    showMessage(
                        ok ? (i18n.copiedApiUrl || "Copied JSON API URL") : (i18n.copyFailed || "Copy failed"),
                        2500,
                        ok ? "info" : "error",
                    );
                });
            } catch (error) {
                showMessage(error instanceof Error ? error.message : String(error), 3500, "error");
            }
        });
        settingsBtn.addEventListener("click", () => options.onOpenSettings());

        updateToolbarState();
        rebuildParamsDrawer();
        void loadCurrentView(false);
    };

    const syncFromSettings = (next: PluginSettings): void => {
        state = normalizeSettings(next);
        if (dialog && refs) {
            updateToolbarState();
            rebuildParamsDrawer();
            void loadCurrentView(false);
        }
    };

    return {open, syncFromSettings, close};
}
