/**
 * 基于结构化 JSON 数据自行绘制的思源原生风格开发者资料卡片组件。
 * 完整支持 full/compact 布局、自定义名称、图标展示、板块隐藏控制、分类占比条、迷你走势图与作品点击下钻。
 */
import {loadProxiedImageDataUri} from "./api";
import {
    createExternalLink,
    createSiYuanIcon,
    createSparklineSvg,
    el,
    formatDateTime,
    formatInt,
    formatPercent,
    formatSignedInt,
    packageTypeIconId,
    packageTypeLabel,
    pickLocalizedText,
} from "./format";
import type {
    CategoryBreakdownItem,
    DeveloperDataResponse,
    DeveloperHideKey,
    DeveloperLayout,
    I18nDict,
    PackageType,
    RatingDistribution,
} from "./types";

export interface DeveloperRenderOptions {
    layout: DeveloperLayout;
    customName: string;
    showIcons: boolean;
    hide: DeveloperHideKey[];
    lang: "zh" | "en";
    fromCache: boolean;
    elapsedMs: number;
    onSelectPackage?: (repo: string) => void;
}

export interface RenderedDeveloperView {
    element: HTMLElement;
    dispose: () => void;
}

const CATEGORY_COLOR_VARS: Record<PackageType, string> = {
    plugins: "var(--b3-theme-primary)",
    themes: "var(--b3-theme-secondary)",
    widgets: "var(--b3-theme-success)",
    icons: "var(--b3-card-info-color)",
    templates: "var(--b3-card-warning-color)",
};

function buildMiniRatingBar(distribution: RatingDistribution, total: number, i18n: I18nDict): HTMLElement {
    const wrap = el("div", "sbs-demo-mini-dist");
    const safeTotal = total > 0 ? total : distribution.reduce((sum, n) => sum + n, 0) || 1;
    for (let star = 5; star >= 1; star--) {
        const count = distribution[star - 1] ?? 0;
        const pct = Math.round((count / safeTotal) * 100);
        const item = el("div", "sbs-demo-mini-dist-item");
        item.appendChild(el("span", "sbs-demo-mini-dist-label", `${star}${i18n.starUnit || "★"}`));
        const track = el("div", "sbs-demo-dist-track");
        const bar = el("div", "sbs-demo-dist-bar");
        bar.style.width = `${Math.max(count > 0 ? 3 : 0, pct)}%`;
        track.appendChild(bar);
        item.appendChild(track);
        item.appendChild(el("span", "sbs-demo-mini-dist-count", formatInt(count)));
        wrap.appendChild(item);
    }
    return wrap;
}

function buildCategoryBreakdown(items: CategoryBreakdownItem[], hideDelta: boolean, i18n: I18nDict): HTMLElement {
    const section = el("section", "sbs-demo-card sbs-demo-cat-card");
    section.appendChild(el("div", "sbs-demo-section-title", i18n.devCategoriesTitle || "Category Breakdown"));

    const bar = el("div", "sbs-demo-stacked-bar");
    for (const item of items) {
        const seg = el("div", "sbs-demo-stacked-seg");
        seg.style.width = `${Math.max(2, item.downloadShare * 100)}%`;
        seg.style.backgroundColor = CATEGORY_COLOR_VARS[item.type];
        seg.title = `${packageTypeLabel(item.type, i18n)}: ${formatInt(item.downloads)} (${formatPercent(item.downloadShare)})`;
        bar.appendChild(seg);
    }
    section.appendChild(bar);

    const grid = el("div", "sbs-demo-cat-grid");
    for (const item of items) {
        const pill = el("div", "sbs-demo-cat-pill");
        const head = el("div", "sbs-demo-cat-head");
        const dot = el("span", "sbs-demo-legend-dot");
        dot.style.backgroundColor = CATEGORY_COLOR_VARS[item.type];
        head.appendChild(dot);
        head.appendChild(el("span", "sbs-demo-cat-name", packageTypeLabel(item.type, i18n)));
        head.appendChild(el("span", "sbs-demo-badge", `${item.count}`));
        pill.appendChild(head);

        const stats = el("div", "sbs-demo-cat-stats");
        stats.appendChild(el("span", "sbs-demo-cat-dl", `${formatInt(item.downloads)} (${formatPercent(item.downloadShare)})`));
        if (!hideDelta && item.downloadDelta24h !== null && item.downloadDelta24h !== 0) {
            stats.appendChild(el("span", "sbs-demo-delta sbs-demo-delta--up", formatSignedInt(item.downloadDelta24h)));
        }
        pill.appendChild(stats);
        grid.appendChild(pill);
    }
    section.appendChild(grid);
    return section;
}

/** 渲染完整的思源原生风格开发者资料卡片。 */
export function renderDeveloperView(
    data: DeveloperDataResponse,
    options: DeveloperRenderOptions,
    i18n: I18nDict,
): RenderedDeveloperView {
    const disposers: Array<() => void> = [];
    const hidden = new Set<DeveloperHideKey>(options.hide);
    const isCompact = options.layout === "compact";
    const root = el("div", `sbs-demo-view sbs-demo-dev-view${isCompact ? " sbs-demo-dev-view--compact" : ""}`);

    const displayName = options.customName.trim() || data.developer.author || data.developer.owner;

    // 1. 头部资料区
    if (!hidden.has("title")) {
        const header = el("section", "sbs-demo-card sbs-demo-dev-header");
        const profile = el("div", "sbs-demo-dev-profile");

        if (!hidden.has("avatar")) {
            const avatarWrap = el("div", "sbs-demo-avatar");
            const fallbackAvatar = () => el("span", "sbs-demo-avatar-fallback", displayName.slice(0, 1).toUpperCase());
            avatarWrap.appendChild(fallbackAvatar());
            if (data.developer.avatarUrl) {
                let disposed = false;
                disposers.push(() => {
                    disposed = true;
                });
                void loadProxiedImageDataUri(data.developer.avatarUrl).then((dataUri) => {
                    if (disposed || !dataUri) {
                        return;
                    }
                    const img = document.createElement("img");
                    img.src = dataUri;
                    img.alt = displayName;
                    img.loading = "lazy";
                    img.addEventListener("error", () => {
                        avatarWrap.replaceChildren(fallbackAvatar());
                    }, {once: true});
                    avatarWrap.replaceChildren(img);
                });
            }
            profile.appendChild(avatarWrap);
        }

        const identity = el("div", "sbs-demo-dev-identity");
        const titleRow = el("div", "sbs-demo-pkg-title-row");
        titleRow.appendChild(el("h3", "sbs-demo-pkg-name", displayName));
        titleRow.appendChild(el("span", "sbs-demo-badge sbs-demo-badge--primary", `@${data.developer.owner}`));
        if (data.meta.stale) {
            titleRow.appendChild(el("span", "sbs-demo-badge sbs-demo-badge--warning", i18n.staleBadge || "Stale"));
        }
        titleRow.appendChild(el(
            "span",
            "sbs-demo-badge",
            options.fromCache ? (i18n.cacheHit || "Cached") : `${i18n.liveFetch || "Live"} · ${options.elapsedMs}ms`,
        ));
        identity.appendChild(titleRow);

        const subRow = el("div", "sbs-demo-pkg-meta");
        const countSummary = data.summary.packageCount === data.summary.totalPackageCount
            ? `${formatInt(data.summary.packageCount)} ${i18n.devPackages || "Packages"}`
            : `${formatInt(data.summary.packageCount)} / ${formatInt(data.summary.totalPackageCount)} ${i18n.devPackages || "Packages"}`;
        subRow.appendChild(el("span", "sbs-demo-muted", countSummary));
        if (data.developer.authors.length > 1) {
            subRow.appendChild(el("span", "sbs-demo-dot", "·"));
            subRow.appendChild(el("span", "sbs-demo-muted", data.developer.authors.join(", ")));
        }
        identity.appendChild(subRow);
        profile.appendChild(identity);
        header.appendChild(profile);

        const ghLink = createExternalLink(data.developer.profileUrl, "b3-button b3-button--text sbs-demo-btn-sm sbs-demo-soft-btn", "");
        ghLink.appendChild(createSiYuanIcon("iconLink", "sbs-demo-btn-icon"));
        ghLink.appendChild(el("span", "", i18n.openGitHub || "GitHub"));
        header.appendChild(ghLink);

        root.appendChild(header);
    }

    // 2. 开发者核心 KPI 摘要
    const kpiGrid = el("section", "sbs-demo-kpi-grid");

    // 总下载量
    const kpiDownloads = el("div", "sbs-demo-card sbs-demo-kpi");
    const dlHead = el("div", "sbs-demo-kpi-head");
    dlHead.appendChild(el("span", "sbs-demo-kpi-label", i18n.devTotalDownloads || "Total Downloads"));
    if (!hidden.has("delta") && data.summary.downloadDelta24h !== null) {
        const cls = data.summary.downloadDelta24h > 0 ? "sbs-demo-delta sbs-demo-delta--up" : "sbs-demo-delta";
        dlHead.appendChild(el("span", cls, `${formatSignedInt(data.summary.downloadDelta24h)} / 24h`));
    }
    kpiDownloads.appendChild(dlHead);
    kpiDownloads.appendChild(el("div", "sbs-demo-kpi-value sbs-demo-color-primary", formatInt(data.summary.totalDownloads)));
    if (data.summary.topPackage) {
        kpiDownloads.appendChild(el("div", "sbs-demo-kpi-sub", `${i18n.devTopPackage || "Top"}: ${data.summary.topPackage.displayName}`));
    }
    kpiGrid.appendChild(kpiDownloads);

    // 作品总数 & 篇均下载
    const kpiPackages = el("div", "sbs-demo-card sbs-demo-kpi");
    kpiPackages.appendChild(el("div", "sbs-demo-kpi-head")).appendChild(el("span", "sbs-demo-kpi-label", i18n.devPackages || "Packages"));
    kpiPackages.appendChild(el("div", "sbs-demo-kpi-value", formatInt(data.summary.packageCount)));
    kpiPackages.appendChild(el(
        "div",
        "sbs-demo-kpi-sub",
        `${i18n.devAvgDownloads || "Avg"}: ${formatInt(data.summary.averageDownloadsPerPackage)}`,
    ));
    kpiGrid.appendChild(kpiPackages);

    // 汇总评分
    if (!hidden.has("rating")) {
        const kpiRating = el("div", "sbs-demo-card sbs-demo-kpi");
        const ratingHead = el("div", "sbs-demo-kpi-head");
        ratingHead.appendChild(el("span", "sbs-demo-kpi-label", i18n.kpiRating || "Rating"));
        if (!hidden.has("delta") && data.summary.rating && data.summary.ratingCountDelta24h !== null && data.summary.ratingCountDelta24h !== 0) {
            ratingHead.appendChild(el("span", "sbs-demo-delta sbs-demo-delta--up", `${formatSignedInt(data.summary.ratingCountDelta24h)} / 24h`));
        }
        kpiRating.appendChild(ratingHead);
        if (data.summary.rating) {
            kpiRating.appendChild(el("div", "sbs-demo-kpi-value sbs-demo-color-secondary", `${data.summary.rating.average.toFixed(2)} ★`));
            kpiRating.appendChild(el("div", "sbs-demo-kpi-sub", `${formatInt(data.summary.rating.count)} ${i18n.kpiRatingsCount || "ratings"}`));
        } else {
            kpiRating.appendChild(el("div", "sbs-demo-kpi-value sbs-demo-muted", i18n.kpiUnrated || "Unrated"));
        }
        kpiGrid.appendChild(kpiRating);

        // 已评分作品数
        const kpiRated = el("div", "sbs-demo-card sbs-demo-kpi");
        kpiRated.appendChild(el("div", "sbs-demo-kpi-head")).appendChild(el("span", "sbs-demo-kpi-label", i18n.devRatedPackages || "Rated Packages"));
        kpiRated.appendChild(el("div", "sbs-demo-kpi-value", `${data.summary.ratedPackageCount} / ${data.summary.packageCount}`));
        if (data.summary.topPackage) {
            kpiRated.appendChild(el("div", "sbs-demo-kpi-sub", `${i18n.devTopPackage || "Top"}: ${data.summary.topPackage.displayName}`));
        }
        kpiGrid.appendChild(kpiRated);
    }

    root.appendChild(kpiGrid);

    // 汇总五星分布（仅当全部已评分包都带 distribution 且未隐藏评分时展示）
    if (!isCompact && !hidden.has("rating") && data.summary.rating?.distribution) {
        const distSection = el("section", "sbs-demo-card sbs-demo-dist");
        const head = el("div", "sbs-demo-section-head");
        head.appendChild(el("span", "sbs-demo-section-title", i18n.ratingDistTitle || "Rating Distribution"));
        head.appendChild(el("span", "sbs-demo-muted", `${formatInt(data.summary.rating.count)} ${i18n.kpiRatingsCount || "ratings"}`));
        distSection.appendChild(head);
        distSection.appendChild(buildMiniRatingBar(data.summary.rating.distribution, data.summary.rating.count, i18n));
        root.appendChild(distSection);
    }

    // 3. 分类占比统计
    if (!isCompact && !hidden.has("types") && data.categories.breakdown.length > 0) {
        root.appendChild(buildCategoryBreakdown(data.categories.breakdown, hidden.has("delta"), i18n));
    }

    // 4. 作品明细列表
    if (!isCompact && !hidden.has("packages")) {
        const listCard = el("section", "sbs-demo-card sbs-demo-pkg-list-card");
        const head = el("div", "sbs-demo-section-head");
        head.appendChild(el("span", "sbs-demo-section-title", i18n.devPackagesTitle || "Packages"));
        head.appendChild(el(
            "span",
            "sbs-demo-muted",
            `${i18n.devShowing || "Showing"} ${data.packages.length} ${i18n.devOf || "of"} ${data.summary.packageCount}`,
        ));
        listCard.appendChild(head);

        if (data.packages.length === 0) {
            listCard.appendChild(el("div", "sbs-demo-empty", i18n.devNoPackages || "No packages matched"));
        } else {
            const list = el("div", "sbs-demo-pkg-list");
            for (const pkg of data.packages) {
                const item = el("div", "b3-list-item sbs-demo-pkg-row");
                item.tabIndex = 0;
                item.setAttribute("role", "button");
                item.title = i18n.devClickToChart || "Click to inspect trend chart";

                const onActivate = () => options.onSelectPackage?.(pkg.repo);
                const onKeyDown = (event: KeyboardEvent) => {
                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onActivate();
                    }
                };
                item.addEventListener("click", onActivate);
                item.addEventListener("keydown", onKeyDown);
                disposers.push(() => {
                    item.removeEventListener("click", onActivate);
                    item.removeEventListener("keydown", onKeyDown);
                });

                item.appendChild(el("span", `sbs-demo-pkg-rank${pkg.rank === 1 ? " sbs-demo-pkg-rank--top" : ""}`, `#${pkg.rank}`));

                if (options.showIcons) {
                    const iconBox = el("div", "sbs-demo-pkg-row-icon");
                    const fallbackRowIcon = () => createSiYuanIcon(packageTypeIconId(pkg.type), "sbs-demo-pkg-row-icon-svg");
                    iconBox.appendChild(fallbackRowIcon());
                    if (pkg.iconUrl) {
                        let disposed = false;
                        disposers.push(() => {
                            disposed = true;
                        });
                        void loadProxiedImageDataUri(pkg.iconUrl).then((dataUri) => {
                            if (disposed || !dataUri) {
                                return;
                            }
                            const img = document.createElement("img");
                            img.src = dataUri;
                            img.alt = pkg.name;
                            img.loading = "lazy";
                            img.addEventListener("error", () => {
                                iconBox.replaceChildren(fallbackRowIcon());
                            }, {once: true});
                            iconBox.replaceChildren(img);
                        });
                    }
                    item.appendChild(iconBox);
                }

                const body = el("div", "sbs-demo-pkg-row-body");
                const nameLine = el("div", "sbs-demo-pkg-row-title");
                const pkgDisplay = pickLocalizedText(pkg.displayNames, pkg.displayName || pkg.name, options.lang);
                nameLine.appendChild(el("span", "sbs-demo-pkg-row-name", pkgDisplay));
                if (pkg.type) {
                    nameLine.appendChild(el("span", "sbs-demo-badge", packageTypeLabel(pkg.type, i18n)));
                }
                body.appendChild(nameLine);

                const desc = pickLocalizedText(pkg.descriptions, pkg.description, options.lang);
                body.appendChild(el("div", "sbs-demo-pkg-row-desc", desc || pkg.repo));
                item.appendChild(body);

                if (!hidden.has("sparklines")) {
                    const spark = createSparklineSvg(pkg.sparklines.downloads);
                    if (spark) {
                        const sparkWrap = el("div", "sbs-demo-pkg-row-spark");
                        sparkWrap.appendChild(spark);
                        item.appendChild(sparkWrap);
                    }
                }

                const metrics = el("div", "sbs-demo-pkg-row-metrics");
                const dlLine = el("div", "sbs-demo-pkg-row-dl");
                dlLine.appendChild(el("span", "sbs-demo-pkg-row-num", formatInt(pkg.downloads)));
                dlLine.appendChild(el("span", "sbs-demo-muted", `(${formatPercent(pkg.downloadShare)})`));
                if (!hidden.has("delta") && pkg.downloadDelta24h !== null && pkg.downloadDelta24h !== 0) {
                    dlLine.appendChild(el("span", "sbs-demo-delta sbs-demo-delta--up", formatSignedInt(pkg.downloadDelta24h)));
                }
                metrics.appendChild(dlLine);

                if (!hidden.has("rating")) {
                    const rLine = el("div", "sbs-demo-pkg-row-rating");
                    if (pkg.rating) {
                        rLine.appendChild(el("span", "sbs-demo-color-secondary", `${pkg.rating.average.toFixed(2)} ★`));
                        rLine.appendChild(el("span", "sbs-demo-muted", `(${formatInt(pkg.rating.count)})`));
                    } else {
                        rLine.appendChild(el("span", "sbs-demo-muted", i18n.kpiUnrated || "Unrated"));
                    }
                    metrics.appendChild(rLine);
                }
                item.appendChild(metrics);
                list.appendChild(item);
            }
            listCard.appendChild(list);
        }
        root.appendChild(listCard);
    }

    // 5. 底部元信息与版权归属
    if (!hidden.has("updated")) {
        const footer = el("footer", "sbs-demo-footer");
        const left = el("div", "sbs-demo-footer-group");
        left.appendChild(el("span", "sbs-demo-muted", `${i18n.updatedLabel || "Updated"}: ${formatDateTime(data.meta.lastUpdated)}`));
        footer.appendChild(left);

        const right = el("div", "sbs-demo-footer-group");
        right.appendChild(el("span", "sbs-demo-muted", `${i18n.attributionPrefix || "Data"}:`));
        right.appendChild(createExternalLink(
            data.meta.attribution.url,
            "sbs-demo-link",
            `${data.meta.attribution.source} (${data.meta.attribution.license})`,
        ));
        footer.appendChild(right);
        root.appendChild(footer);
    }

    return {
        element: root,
        dispose: () => {
            for (const fn of disposers) {
                fn();
            }
        },
    };
}
