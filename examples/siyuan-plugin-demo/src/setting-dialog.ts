/**
 * 基于思源原生 Setting 类的完整插件设置界面。
 * 覆盖连接配置、图表全部默认参数、开发者卡片全部默认参数及缓存/重置操作。
 */
import {Setting, showMessage, type Plugin} from "siyuan";
import {clearApiCache} from "./api";
import {el} from "./format";
import {logError} from "./logger";
import {
    ALL_DEVELOPER_HIDE_KEYS,
    ALL_DEVELOPER_LAYOUTS,
    ALL_DEVELOPER_SORTS,
    ALL_LANGUAGES,
    ALL_METRICS,
    ALL_PACKAGE_TYPES,
    ALL_RANGES,
    cloneDefaultSettings,
    normalizeSettings,
    saveSettings,
} from "./settings";
import type {
    ApiLanguage,
    ChartRange,
    DeveloperHideKey,
    DeveloperLayout,
    DeveloperSort,
    I18nDict,
    Metric,
    PackageType,
    PluginSettings,
    ViewMode,
} from "./types";

export interface SettingsDialogController {
    open: () => void;
    close: () => void;
}

function createTextInput(value: string, placeholder = "", widthClass = "fn__size200"): HTMLInputElement {
    const input = document.createElement("input");
    input.type = "text";
    input.className = `b3-text-field fn__flex-center ${widthClass}`;
    input.value = value;
    input.placeholder = placeholder;
    return input;
}

function createNumberInput(value: number, min: number, max: number, step = 1): HTMLInputElement {
    const input = document.createElement("input");
    input.type = "number";
    input.className = "b3-text-field fn__flex-center fn__size200";
    input.value = String(value);
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    return input;
}

function createSwitch(checked: boolean): HTMLInputElement {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.className = "b3-switch fn__flex-center";
    input.checked = checked;
    return input;
}

function createSelect<T extends string>(
    options: ReadonlyArray<{value: T; label: string;}>,
    selected: T,
): HTMLSelectElement {
    const select = document.createElement("select");
    select.className = "b3-select fn__flex-center fn__size200";
    for (const item of options) {
        const opt = document.createElement("option");
        opt.value = item.value;
        opt.textContent = item.label;
        opt.selected = item.value === selected;
        select.appendChild(opt);
    }
    return select;
}

function createCheckboxGroup<T extends string>(
    items: ReadonlyArray<{value: T; label: string;}>,
    selected: readonly T[],
    requireOne = false,
): {
    container: HTMLElement;
    getValues: () => T[];
    setValues: (values: readonly T[]) => void;
} {
    const container = el("div", "sbs-demo-setting-checks");
    const inputs = new Map<T, HTMLInputElement>();
    const selectedSet = new Set(selected);

    for (const item of items) {
        const label = el("label", "sbs-demo-check-chip");
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = selectedSet.has(item.value);
        checkbox.addEventListener("change", () => {
            if (requireOne && !Array.from(inputs.values()).some((node) => node.checked)) {
                checkbox.checked = true;
            }
        });
        inputs.set(item.value, checkbox);
        label.appendChild(checkbox);
        label.appendChild(el("span", "", item.label));
        container.appendChild(label);
    }

    return {
        container,
        getValues: () => items.filter((item) => inputs.get(item.value)?.checked).map((item) => item.value),
        setValues: (values) => {
            const set = new Set(values);
            for (const item of items) {
                const input = inputs.get(item.value);
                if (input) {
                    input.checked = set.has(item.value);
                }
            }
        },
    };
}

function metricLabel(metric: Metric, i18n: I18nDict): string {
    if (metric === "downloads") return i18n.metricDownloads || "Downloads";
    if (metric === "rating") return i18n.metricRating || "Avg Rating";
    return i18n.metricRatings || "Rating Count";
}

function rangeLabel(range: ChartRange, i18n: I18nDict): string {
    switch (range) {
        case "30d": return i18n.range30d || "30 days";
        case "90d": return i18n.range90d || "90 days";
        case "1y": return i18n.range1y || "1 year";
        case "all": return i18n.rangeAll || "All time";
        case "custom": return i18n.rangeCustom || "Custom";
    }
}

function langLabel(lang: ApiLanguage, i18n: I18nDict): string {
    if (lang === "zh") return i18n.langZh || "中文";
    if (lang === "en") return i18n.langEn || "English";
    return i18n.langAuto || "Auto";
}

function typeLabel(type: PackageType, i18n: I18nDict): string {
    switch (type) {
        case "plugins": return i18n.typePlugins || "Plugins";
        case "themes": return i18n.typeThemes || "Themes";
        case "widgets": return i18n.typeWidgets || "Widgets";
        case "icons": return i18n.typeIcons || "Icons";
        case "templates": return i18n.typeTemplates || "Templates";
    }
}

function sortLabel(sort: DeveloperSort, i18n: I18nDict): string {
    switch (sort) {
        case "downloads": return i18n.sortDownloads || "Downloads";
        case "rating": return i18n.sortRating || "Average rating";
        case "ratings": return i18n.sortRatings || "Rating count";
        case "delta24h": return i18n.sortDelta24h || "24h downloads";
        case "updated": return i18n.sortUpdated || "Recently updated";
        case "name": return i18n.sortName || "Name";
    }
}

function layoutLabel(layout: DeveloperLayout, i18n: I18nDict): string {
    return layout === "compact" ? (i18n.layoutCompact || "Compact") : (i18n.layoutFull || "Full");
}

function hideLabel(key: DeveloperHideKey, i18n: I18nDict): string {
    switch (key) {
        case "avatar": return i18n.hideAvatar || "Avatar";
        case "rating": return i18n.hideRating || "Rating";
        case "delta": return i18n.hideDelta || "24h delta";
        case "types": return i18n.hideTypes || "Categories";
        case "packages": return i18n.hidePackages || "Package list";
        case "sparklines": return i18n.hideSparklines || "Sparklines";
        case "title": return i18n.hideTitle || "Header title";
        case "updated": return i18n.hideUpdated || "Updated footer";
    }
}

/** 创建原生 Setting 弹窗控制器。 */
export function createSettingsDialog(options: {
    plugin: Plugin;
    i18n: I18nDict;
    getSettings: () => PluginSettings;
    onSaved: (next: PluginSettings) => void;
}): SettingsDialogController {
    let activeSetting: Setting | null = null;

    const close = (): void => {
        if (activeSetting) {
            const target = activeSetting;
            activeSetting = null;
            target.close();
        }
    };

    const open = (): void => {
        close();
        const {plugin, i18n} = options;
        const current = options.getSettings();

        const apiBaseUrlInput = createTextInput(current.apiBaseUrl, "https://...", "fn__size300");
        const defaultViewSelect = createSelect<ViewMode>([
            {value: "chart", label: i18n.tabChart || "Package Chart"},
            {value: "developer", label: i18n.tabDeveloper || "Developer Card"},
        ], current.defaultView);
        const langSelect = createSelect(
            ALL_LANGUAGES.map((value) => ({value, label: langLabel(value, i18n)})),
            current.lang,
        );
        const timeoutInput = createNumberInput(current.requestTimeoutMs, 3000, 60000, 1000);
        const cacheTtlInput = createNumberInput(current.cacheTtlSec, 0, 3600, 30);
        const debugSwitch = createSwitch(current.enableDebugLog);

        // 图表设置控件
        const chartRepoInput = createTextInput(current.chartRepo, i18n.repoPlaceholder || "owner/repo", "fn__size300");
        const chartMetricsGroup = createCheckboxGroup(
            ALL_METRICS.map((value) => ({value, label: metricLabel(value, i18n)})),
            current.chartMetrics,
            true,
        );
        const chartRangeSelect = createSelect(
            ALL_RANGES.map((value) => ({value, label: rangeLabel(value, i18n)})),
            current.chartRange,
        );
        const datesWrap = el("div", "sbs-demo-date-pair");
        const chartStartInput = document.createElement("input");
        chartStartInput.type = "date";
        chartStartInput.className = "b3-text-field";
        chartStartInput.value = current.chartStart;
        const chartEndInput = document.createElement("input");
        chartEndInput.type = "date";
        chartEndInput.className = "b3-text-field";
        chartEndInput.value = current.chartEnd;
        datesWrap.appendChild(chartStartInput);
        datesWrap.appendChild(el("span", "sbs-demo-muted", "→"));
        datesWrap.appendChild(chartEndInput);

        const syncDateInputs = (): void => {
            const isCustom = chartRangeSelect.value === "custom";
            chartStartInput.disabled = !isCustom;
            chartEndInput.disabled = !isCustom;
        };
        syncDateInputs();
        chartRangeSelect.addEventListener("change", syncDateInputs);

        const heightWrap = el("div", "sbs-demo-slider-wrap");
        const heightSlider = document.createElement("input");
        heightSlider.type = "range";
        heightSlider.className = "b3-slider";
        heightSlider.min = "200";
        heightSlider.max = "640";
        heightSlider.step = "20";
        heightSlider.value = String(current.chartHeight);
        const heightValueLabel = el("span", "sbs-demo-slider-val", `${current.chartHeight}px`);
        heightSlider.addEventListener("input", () => {
            heightValueLabel.textContent = `${heightSlider.value}px`;
        });
        heightWrap.appendChild(heightSlider);
        heightWrap.appendChild(heightValueLabel);

        type ChartToggleKey =
            | "chartShowTitle"
            | "chartShowLegend"
            | "chartShowGrid"
            | "chartShowArea"
            | "chartShowUpdated"
            | "chartShowDelta"
            | "chartShowDistribution";
        const chartToggleDefs: Array<{key: ChartToggleKey; label: string;}> = [
            {key: "chartShowTitle", label: i18n.optTitle || "Title"},
            {key: "chartShowLegend", label: i18n.optLegend || "Legend"},
            {key: "chartShowGrid", label: i18n.optGrid || "Grid"},
            {key: "chartShowArea", label: i18n.optArea || "Area fill"},
            {key: "chartShowUpdated", label: i18n.optUpdated || "Updated time"},
            {key: "chartShowDelta", label: i18n.optDelta || "24h delta"},
            {key: "chartShowDistribution", label: i18n.optDistribution || "5-star bars"},
        ];
        const chartToggleGroup = createCheckboxGroup<ChartToggleKey>(
            chartToggleDefs.map((item) => ({value: item.key, label: item.label})),
            chartToggleDefs.filter((item) => current[item.key]).map((item) => item.key),
            false,
        );

        // 开发者卡片设置控件
        const devOwnerInput = createTextInput(current.developerOwner, i18n.ownerPlaceholder || "owner", "fn__size200");
        const devTypesGroup = createCheckboxGroup(
            ALL_PACKAGE_TYPES.map((value) => ({value, label: typeLabel(value, i18n)})),
            current.developerTypes,
            false,
        );
        const devSortSelect = createSelect(
            ALL_DEVELOPER_SORTS.map((value) => ({value, label: sortLabel(value, i18n)})),
            current.developerSort,
        );
        const devLimitInput = createNumberInput(current.developerLimit, 0, 100, 1);
        const devLayoutSelect = createSelect(
            ALL_DEVELOPER_LAYOUTS.map((value) => ({value, label: layoutLabel(value, i18n)})),
            current.developerLayout,
        );
        const devCustomNameInput = createTextInput(
            current.developerCustomName,
            i18n.customNamePlaceholder || "",
            "fn__size200",
        );
        const devIconsSwitch = createSwitch(current.developerShowIcons);
        const devHideGroup = createCheckboxGroup(
            ALL_DEVELOPER_HIDE_KEYS.map((value) => ({value, label: hideLabel(value, i18n)})),
            current.developerHide,
            false,
        );

        // 维护按钮组
        const actionsWrap = el("div", "sbs-demo-setting-actions");
        const clearCacheBtn = el("button", "b3-button b3-button--outline", i18n.clearCacheBtn || "Clear API Cache");
        clearCacheBtn.type = "button";
        clearCacheBtn.addEventListener("click", () => {
            clearApiCache();
            showMessage(i18n.cacheCleared || "API cache cleared", 2500, "info");
        });

        const resetBtn = el("button", "b3-button b3-button--cancel", i18n.resetDefaultsBtn || "Restore Defaults");
        resetBtn.type = "button";
        resetBtn.addEventListener("click", () => {
            const def = cloneDefaultSettings();
            apiBaseUrlInput.value = def.apiBaseUrl;
            defaultViewSelect.value = def.defaultView;
            langSelect.value = def.lang;
            timeoutInput.value = String(def.requestTimeoutMs);
            cacheTtlInput.value = String(def.cacheTtlSec);
            debugSwitch.checked = def.enableDebugLog;
            chartRepoInput.value = def.chartRepo;
            chartMetricsGroup.setValues(def.chartMetrics);
            chartRangeSelect.value = def.chartRange;
            chartStartInput.value = def.chartStart;
            chartEndInput.value = def.chartEnd;
            syncDateInputs();
            heightSlider.value = String(def.chartHeight);
            heightValueLabel.textContent = `${def.chartHeight}px`;
            chartToggleGroup.setValues(chartToggleDefs.filter((item) => def[item.key]).map((item) => item.key));
            devOwnerInput.value = def.developerOwner;
            devTypesGroup.setValues(def.developerTypes);
            devSortSelect.value = def.developerSort;
            devLimitInput.value = String(def.developerLimit);
            devLayoutSelect.value = def.developerLayout;
            devCustomNameInput.value = def.developerCustomName;
            devIconsSwitch.checked = def.developerShowIcons;
            devHideGroup.setValues(def.developerHide);
            showMessage(i18n.defaultsRestored || "Settings restored to defaults", 2500, "info");
        });
        actionsWrap.appendChild(clearCacheBtn);
        actionsWrap.appendChild(resetBtn);

        const setting = new Setting({
            width: "768px",
            height: "80vh",
            destroyCallback: () => {
                if (activeSetting === setting) {
                    activeSetting = null;
                }
            },
            confirmCallback: () => {
                const selectedToggles = new Set(chartToggleGroup.getValues());
                const candidate = normalizeSettings({
                    apiBaseUrl: apiBaseUrlInput.value,
                    defaultView: defaultViewSelect.value,
                    lang: langSelect.value,
                    requestTimeoutMs: Number(timeoutInput.value),
                    cacheTtlSec: Number(cacheTtlInput.value),
                    enableDebugLog: debugSwitch.checked,

                    chartRepo: chartRepoInput.value,
                    chartMetrics: chartMetricsGroup.getValues(),
                    chartRange: chartRangeSelect.value,
                    chartStart: chartStartInput.value,
                    chartEnd: chartEndInput.value,
                    chartHeight: Number(heightSlider.value),
                    chartShowTitle: selectedToggles.has("chartShowTitle"),
                    chartShowLegend: selectedToggles.has("chartShowLegend"),
                    chartShowGrid: selectedToggles.has("chartShowGrid"),
                    chartShowArea: selectedToggles.has("chartShowArea"),
                    chartShowUpdated: selectedToggles.has("chartShowUpdated"),
                    chartShowDelta: selectedToggles.has("chartShowDelta"),
                    chartShowDistribution: selectedToggles.has("chartShowDistribution"),

                    developerOwner: devOwnerInput.value,
                    developerTypes: devTypesGroup.getValues(),
                    developerSort: devSortSelect.value,
                    developerLimit: Number(devLimitInput.value),
                    developerLayout: devLayoutSelect.value,
                    developerCustomName: devCustomNameInput.value,
                    developerShowIcons: devIconsSwitch.checked,
                    developerHide: devHideGroup.getValues(),
                });

                void saveSettings(plugin, candidate).then((saved) => {
                    options.onSaved(saved);
                    showMessage(i18n.settingsSaved || "Settings saved", 2500, "info");
                }).catch((error) => {
                    logError("保存插件设置失败", error);
                    showMessage(`${i18n.saveFailed || "Failed to save settings"}: ${error instanceof Error ? error.message : String(error)}`, 5000, "error");
                });
            },
        });

        // 基础连接与通用设置
        setting.addItem({
            title: i18n.settingApiBaseUrl || "API Base URL",
            description: i18n.settingApiBaseUrlDesc,
            actionElement: apiBaseUrlInput,
        });
        setting.addItem({
            title: i18n.settingDefaultView || "Default View",
            description: i18n.settingDefaultViewDesc,
            actionElement: defaultViewSelect,
        });
        setting.addItem({
            title: i18n.settingLang || "Language",
            description: i18n.settingLangDesc,
            actionElement: langSelect,
        });
        setting.addItem({
            title: i18n.settingTimeout || "Request Timeout (ms)",
            description: i18n.settingTimeoutDesc,
            actionElement: timeoutInput,
        });
        setting.addItem({
            title: i18n.settingCacheTtl || "Cache TTL (sec)",
            description: i18n.settingCacheTtlDesc,
            actionElement: cacheTtlInput,
        });
        setting.addItem({
            title: i18n.settingDebugLog || "Verbose Debug Logging",
            description: i18n.settingDebugLogDesc,
            actionElement: debugSwitch,
        });

        // 图表参数设置
        setting.addItem({
            title: i18n.settingChartRepo || "Default Package",
            description: i18n.settingChartRepoDesc,
            actionElement: chartRepoInput,
        });
        setting.addItem({
            title: i18n.settingChartMetrics || "Default Chart Metrics",
            description: i18n.settingChartMetricsDesc,
            direction: "column",
            actionElement: chartMetricsGroup.container,
        });
        setting.addItem({
            title: i18n.settingChartRange || "Default Time Range",
            description: i18n.settingChartRangeDesc,
            actionElement: chartRangeSelect,
        });
        setting.addItem({
            title: i18n.settingChartDates || "Custom Start / End Dates",
            description: i18n.settingChartDatesDesc,
            actionElement: datesWrap,
        });
        setting.addItem({
            title: i18n.settingChartHeight || "Default Chart Height",
            description: i18n.settingChartHeightDesc,
            actionElement: heightWrap,
        });
        setting.addItem({
            title: i18n.settingChartOptions || "Chart Visual Options",
            description: i18n.settingChartOptionsDesc,
            direction: "column",
            actionElement: chartToggleGroup.container,
        });

        // 开发者卡片参数设置
        setting.addItem({
            title: i18n.settingDevOwner || "Default Developer",
            description: i18n.settingDevOwnerDesc,
            actionElement: devOwnerInput,
        });
        setting.addItem({
            title: i18n.settingDevTypes || "Default Package Types",
            description: i18n.settingDevTypesDesc,
            direction: "column",
            actionElement: devTypesGroup.container,
        });
        setting.addItem({
            title: i18n.settingDevSort || "Default Sort",
            description: i18n.settingDevSortDesc,
            actionElement: devSortSelect,
        });
        setting.addItem({
            title: i18n.settingDevLimit || "Default Package Limit",
            description: i18n.settingDevLimitDesc,
            actionElement: devLimitInput,
        });
        setting.addItem({
            title: i18n.settingDevLayout || "Default Card Layout",
            description: i18n.settingDevLayoutDesc,
            actionElement: devLayoutSelect,
        });
        setting.addItem({
            title: i18n.settingDevCustomName || "Default Custom Name",
            description: i18n.settingDevCustomNameDesc,
            actionElement: devCustomNameInput,
        });
        setting.addItem({
            title: i18n.settingDevShowIcons || "Show Package Icons",
            description: i18n.settingDevShowIconsDesc,
            actionElement: devIconsSwitch,
        });
        setting.addItem({
            title: i18n.settingDevHide || "Hidden Card Sections",
            description: i18n.settingDevHideDesc,
            direction: "column",
            actionElement: devHideGroup.container,
        });

        // 维护操作
        setting.addItem({
            title: i18n.settingActions || "Maintenance",
            description: i18n.settingActionsDesc,
            actionElement: actionsWrap,
        });

        activeSetting = setting;
        setting.open(i18n.pluginTitle || "Bazaar Stats Demo");
    };

    return {open, close};
}
