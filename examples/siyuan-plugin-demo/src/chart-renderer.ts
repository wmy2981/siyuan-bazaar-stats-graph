/**
 * 基于结构化 JSON 数据自行绘制的思源原生风格包趋势图表组件。
 * 支持多指标自由组合、双 Y 轴自动分配、缺失评分区间断线、面积渐变、网格、交互式十字准星与五星分布条。
 */
import {loadProxiedImageDataUri} from "./api";
import {
    createExternalLink,
    createSiYuanIcon,
    el,
    formatAxisDate,
    formatCompact,
    formatDateOnly,
    formatDateTime,
    formatInt,
    formatSignedInt,
    packageTypeIconId,
    packageTypeLabel,
    pickLocalizedText,
    svgEl,
} from "./format";
import type {ChartDataResponse, ChartSeriesPoint, I18nDict, Metric, RatingDistribution} from "./types";

export interface ChartRenderOptions {
    height: number;
    showTitle: boolean;
    showLegend: boolean;
    showGrid: boolean;
    showArea: boolean;
    showUpdated: boolean;
    showDelta: boolean;
    showDistribution: boolean;
    lang: "zh" | "en";
    fromCache: boolean;
    elapsedMs: number;
    onSelectDeveloper?: (owner: string) => void;
}

export interface RenderedView {
    element: HTMLElement;
    dispose: () => void;
}

interface MetricVisual {
    metric: Metric;
    colorVar: string;
    label: string;
    axis: "left" | "right";
    min: number;
    max: number;
    extract: (point: ChartSeriesPoint) => number | null;
    formatValue: (value: number) => string;
}

let gradientSeq = 0;

function computeDomain(values: number[], isRating: boolean): {min: number; max: number;} {
    if (values.length === 0) {
        return isRating ? {min: 0, max: 5} : {min: 0, max: 1};
    }
    let min = values[0];
    let max = values[0];
    for (const v of values) {
        if (v < min) min = v;
        if (v > max) max = v;
    }
    if (isRating) {
        const lower = Math.max(0, Math.floor((min - 0.35) * 2) / 2);
        const upper = Math.min(5, Math.ceil((max + 0.2) * 2) / 2);
        if (upper - lower < 0.5) {
            return {min: Math.max(0, Math.min(4.5, lower)), max: Math.min(5, Math.max(0.5, upper))};
        }
        return {min: lower, max: upper};
    }
    if (min === max) {
        const pad = Math.max(1, Math.ceil(max * 0.1));
        return {min: Math.max(0, min - pad), max: max + pad};
    }
    const pad = (max - min) * 0.08;
    return {
        min: Math.max(0, Math.floor(min - pad)),
        max: Math.ceil(max + pad),
    };
}

/** 渲染五星评分分布条（5★ 到 1★）。 */
function buildDistributionCard(distribution: RatingDistribution, total: number, i18n: I18nDict): HTMLElement {
    const box = el("section", "sbs-demo-card sbs-demo-dist");
    const header = el("div", "sbs-demo-section-head");
    header.appendChild(el("span", "sbs-demo-section-title", i18n.ratingDistTitle || "Rating Distribution"));
    header.appendChild(el("span", "sbs-demo-muted", `${formatInt(total)} ${i18n.kpiRatingsCount || "ratings"}`));
    box.appendChild(header);

    const rows = el("div", "sbs-demo-dist-rows");
    const safeTotal = total > 0 ? total : distribution.reduce((sum, n) => sum + n, 0) || 1;
    // distribution 索引 0..4 对应 1★..5★，倒序展示 5★..1★
    for (let star = 5; star >= 1; star--) {
        const count = distribution[star - 1] ?? 0;
        const pct = Math.round((count / safeTotal) * 1000) / 10;
        const row = el("div", "sbs-demo-dist-row");
        row.appendChild(el("span", "sbs-demo-dist-star", `${star}${i18n.starUnit || "★"}`));
        const track = el("div", "sbs-demo-dist-track");
        const bar = el("div", "sbs-demo-dist-bar");
        bar.style.width = `${Math.max(count > 0 ? 2 : 0, Math.min(100, pct))}%`;
        track.appendChild(bar);
        row.appendChild(track);
        row.appendChild(el("span", "sbs-demo-dist-count", `${formatInt(count)} (${pct.toFixed(0)}%)`));
        rows.appendChild(row);
    }
    box.appendChild(rows);
    return box;
}

/** 根据 ChartDataResponse 构建完整的图表展示界面与交互生命周期。 */
export function renderChartView(
    data: ChartDataResponse,
    options: ChartRenderOptions,
    i18n: I18nDict,
): RenderedView {
    const disposers: Array<() => void> = [];
    const root = el("div", "sbs-demo-view sbs-demo-chart-view");
    const displayName = pickLocalizedText(data.package.displayNames, data.package.displayName || data.package.name, options.lang);
    const description = pickLocalizedText(data.package.descriptions, data.package.description, options.lang);
    const owner = data.query.owner || data.package.repo.split("/")[0] || "";

    // 1. 头部包信息区
    if (options.showTitle) {
        const header = el("section", "sbs-demo-card sbs-demo-pkg-header");
        const main = el("div", "sbs-demo-pkg-main");

        const iconWrap = el("div", "sbs-demo-pkg-icon");
        const fallbackIcon = () => createSiYuanIcon(packageTypeIconId(data.package.type), "sbs-demo-pkg-icon-fallback");
        iconWrap.appendChild(fallbackIcon());
        if (data.package.iconUrl) {
            let disposed = false;
            disposers.push(() => {
                disposed = true;
            });
            void loadProxiedImageDataUri(data.package.iconUrl).then((dataUri) => {
                if (disposed || !dataUri) {
                    return;
                }
                const img = document.createElement("img");
                img.src = dataUri;
                img.alt = displayName;
                img.loading = "lazy";
                img.addEventListener("error", () => {
                    iconWrap.replaceChildren(fallbackIcon());
                }, {once: true});
                iconWrap.replaceChildren(img);
            });
        }
        main.appendChild(iconWrap);

        const info = el("div", "sbs-demo-pkg-info");
        const titleRow = el("div", "sbs-demo-pkg-title-row");
        titleRow.appendChild(el("h3", "sbs-demo-pkg-name", displayName));
        if (data.package.type) {
            titleRow.appendChild(el("span", "sbs-demo-badge sbs-demo-badge--primary", packageTypeLabel(data.package.type, i18n)));
        }
        if (data.meta.stale) {
            titleRow.appendChild(el("span", "sbs-demo-badge sbs-demo-badge--warning", i18n.staleBadge || "Stale"));
        }
        titleRow.appendChild(el(
            "span",
            "sbs-demo-badge",
            options.fromCache ? (i18n.cacheHit || "Cached") : `${i18n.liveFetch || "Live"} · ${options.elapsedMs}ms`,
        ));
        info.appendChild(titleRow);

        const metaRow = el("div", "sbs-demo-pkg-meta");
        metaRow.appendChild(el("code", "sbs-demo-code", data.package.repo));
        if (data.package.author) {
            metaRow.appendChild(el("span", "sbs-demo-dot", "·"));
            metaRow.appendChild(el("span", "sbs-demo-muted", data.package.author));
        }
        info.appendChild(metaRow);

        if (description) {
            info.appendChild(el("p", "sbs-demo-pkg-desc", description));
        }
        main.appendChild(info);
        header.appendChild(main);

        const actions = el("div", "sbs-demo-pkg-actions");
        if (owner && options.onSelectDeveloper) {
            const devBtn = el("button", "b3-button b3-button--text sbs-demo-btn-sm sbs-demo-soft-btn");
            devBtn.type = "button";
            devBtn.appendChild(createSiYuanIcon("iconAccount", "sbs-demo-btn-icon"));
            devBtn.appendChild(el("span", "", i18n.viewDeveloper || "Developer"));
            const onDevClick = () => options.onSelectDeveloper?.(owner);
            devBtn.addEventListener("click", onDevClick);
            disposers.push(() => devBtn.removeEventListener("click", onDevClick));
            actions.appendChild(devBtn);
        }
        const ghLink = createExternalLink(data.package.repoUrl, "b3-button b3-button--text sbs-demo-btn-sm sbs-demo-soft-btn", "");
        ghLink.appendChild(createSiYuanIcon("iconLink", "sbs-demo-btn-icon"));
        ghLink.appendChild(el("span", "", i18n.openGitHub || "GitHub"));
        actions.appendChild(ghLink);
        header.appendChild(actions);

        root.appendChild(header);
    }

    // 2. KPI 摘要栏
    const kpiGrid = el("section", "sbs-demo-kpi-grid");

    // 累计下载量
    const kpiDl = el("div", "sbs-demo-card sbs-demo-kpi");
    const dlHead = el("div", "sbs-demo-kpi-head");
    dlHead.appendChild(el("span", "sbs-demo-kpi-label", i18n.kpiDownloads || "Downloads"));
    if (options.showDelta && data.current.downloadDelta24h !== null) {
        const deltaText = formatSignedInt(data.current.downloadDelta24h);
        const cls = data.current.downloadDelta24h > 0
            ? "sbs-demo-delta sbs-demo-delta--up"
            : "sbs-demo-delta";
        dlHead.appendChild(el("span", cls, `${deltaText} / 24h`));
    }
    kpiDl.appendChild(dlHead);
    kpiDl.appendChild(el("div", "sbs-demo-kpi-value sbs-demo-color-primary", formatInt(data.current.downloads)));
    if (data.summary.downloads?.start !== null && data.summary.downloads?.start !== undefined) {
        kpiDl.appendChild(el("div", "sbs-demo-kpi-sub", `${formatInt(data.summary.downloads.start)} → ${formatInt(data.current.downloads)}`));
    }
    kpiGrid.appendChild(kpiDl);

    // 区间变化
    const kpiRange = el("div", "sbs-demo-card sbs-demo-kpi");
    kpiRange.appendChild(el("div", "sbs-demo-kpi-head", "")).appendChild(el("span", "sbs-demo-kpi-label", i18n.kpiRangeDelta || "Window Change"));
    const dlStats = data.summary.downloads;
    if (dlStats && dlStats.delta !== null) {
        kpiRange.appendChild(el("div", "sbs-demo-kpi-value", formatSignedInt(dlStats.delta)));
        const subParts: string[] = [];
        if (dlStats.deltaPercent !== null) {
            subParts.push(`${dlStats.deltaPercent >= 0 ? "+" : ""}${dlStats.deltaPercent.toFixed(1)}%`);
        }
        if (dlStats.averagePerDay !== null) {
            subParts.push(`${dlStats.averagePerDay.toFixed(1)}${i18n.kpiDailyAvg || "/day"}`);
        }
        if (subParts.length > 0) {
            kpiRange.appendChild(el("div", "sbs-demo-kpi-sub", subParts.join(" · ")));
        }
    } else {
        kpiRange.appendChild(el("div", "sbs-demo-kpi-value", "—"));
    }
    kpiGrid.appendChild(kpiRange);

    // 评分与人数
    const kpiRating = el("div", "sbs-demo-card sbs-demo-kpi");
    const ratingHead = el("div", "sbs-demo-kpi-head");
    ratingHead.appendChild(el("span", "sbs-demo-kpi-label", i18n.kpiRating || "Rating"));
    if (options.showDelta && data.current.rating && data.current.ratingCountDelta24h !== null && data.current.ratingCountDelta24h !== 0) {
        ratingHead.appendChild(el("span", "sbs-demo-delta sbs-demo-delta--up", `${formatSignedInt(data.current.ratingCountDelta24h)} / 24h`));
    }
    kpiRating.appendChild(ratingHead);
    if (data.current.rating) {
        kpiRating.appendChild(el("div", "sbs-demo-kpi-value sbs-demo-color-secondary", `${data.current.rating.average.toFixed(2)} ★`));
        kpiRating.appendChild(el("div", "sbs-demo-kpi-sub", `${formatInt(data.current.rating.count)} ${i18n.kpiRatingsCount || "ratings"}`));
    } else {
        kpiRating.appendChild(el("div", "sbs-demo-kpi-value sbs-demo-muted", i18n.kpiUnrated || "Unrated"));
    }
    kpiGrid.appendChild(kpiRating);

    // 观测记录与跨度
    const kpiObs = el("div", "sbs-demo-card sbs-demo-kpi");
    kpiObs.appendChild(el("div", "sbs-demo-kpi-head")).appendChild(el("span", "sbs-demo-kpi-label", i18n.kpiPoints || "Observations"));
    kpiObs.appendChild(el("div", "sbs-demo-kpi-value", formatInt(data.summary.observedPoints)));
    const spanText = `${Math.round(data.summary.spanDays)} ${i18n.kpiSpanDays || "days"}`;
    const totalTpl = i18n.kpiTotalCount || "{n} total";
    const totalText = totalTpl.replace("{n}", formatInt(data.summary.fullHistory.pointCount));
    kpiObs.appendChild(el("div", "sbs-demo-kpi-sub", `${spanText} · ${totalText}`));
    kpiGrid.appendChild(kpiObs);

    root.appendChild(kpiGrid);

    // 3. SVG 趋势图卡片
    const chartCard = el("section", "sbs-demo-card sbs-demo-svg-card");
    const visuals = buildMetricVisuals(data, i18n);

    if (options.showLegend && visuals.length > 0) {
        const legend = el("div", "sbs-demo-legend");
        for (const item of visuals) {
            const chip = el("div", "sbs-demo-legend-item");
            const dot = el("span", "sbs-demo-legend-dot");
            dot.style.backgroundColor = item.colorVar;
            chip.appendChild(dot);
            chip.appendChild(el("span", "sbs-demo-legend-label", item.label));
            const latestVal = findLatestValue(data.series, item.extract);
            if (latestVal !== null) {
                chip.appendChild(el("span", "sbs-demo-legend-val", item.formatValue(latestVal)));
            }
            legend.appendChild(chip);
        }
        if (data.summary.hasBoundaryBaseline) {
            legend.appendChild(el("span", "sbs-demo-badge", i18n.baselineTag || "Window baseline"));
        }
        if (visuals.filter((v) => v.axis === "left").length > 1) {
            legend.appendChild(el("span", "sbs-demo-badge", i18n.independentScaleTag || "Normalized left axis (0–100%)"));
        }
        chartCard.appendChild(legend);
    }

    const stage = el("div", "sbs-demo-chart-stage");
    const {svg, dispose: disposeChart} = buildInteractiveSvg(data, visuals, options, i18n, stage);
    disposers.push(disposeChart);
    stage.appendChild(svg);
    chartCard.appendChild(stage);
    root.appendChild(chartCard);

    // 4. 五星评分分布
    if (options.showDistribution && data.current.rating?.distribution) {
        root.appendChild(buildDistributionCard(data.current.rating.distribution, data.current.rating.count, i18n));
    }

    // 5. 底部元信息与版权归属
    if (options.showUpdated) {
        const footer = el("footer", "sbs-demo-footer");
        const left = el("div", "sbs-demo-footer-group");
        left.appendChild(el("span", "sbs-demo-muted", `${i18n.updatedLabel || "Updated"}: ${formatDateTime(data.meta.lastUpdated)}`));
        left.appendChild(el("span", "sbs-demo-dot", "·"));
        left.appendChild(el("span", "sbs-demo-muted", `${i18n.sourceLabel || "Source"}: ${data.meta.source}`));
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

function findLatestValue(series: ChartSeriesPoint[], extract: (p: ChartSeriesPoint) => number | null): number | null {
    for (let i = series.length - 1; i >= 0; i--) {
        const v = extract(series[i]);
        if (v !== null) {
            return v;
        }
    }
    return null;
}

function buildMetricVisuals(data: ChartDataResponse, i18n: I18nDict): MetricVisual[] {
    const selected = data.query.metrics;
    const hasCountAxis = selected.includes("downloads") || selected.includes("ratings");
    const visuals: MetricVisual[] = [];

    for (const metric of selected) {
        if (metric === "downloads") {
            const values = data.series.map((p) => p.downloads).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
            const domain = computeDomain(values, false);
            visuals.push({
                metric,
                colorVar: "var(--b3-theme-primary)",
                label: i18n.metricDownloads || "Downloads",
                axis: "left",
                min: domain.min,
                max: domain.max,
                extract: (p) => (typeof p.downloads === "number" && Number.isFinite(p.downloads) ? p.downloads : null),
                formatValue: (v) => formatInt(v),
            });
        } else if (metric === "rating") {
            const values = data.series.map((p) => p.rating).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
            const domain = computeDomain(values, true);
            visuals.push({
                metric,
                colorVar: "var(--b3-theme-secondary)",
                label: i18n.metricRating || "Avg Rating",
                axis: hasCountAxis ? "right" : "left",
                min: domain.min,
                max: domain.max,
                extract: (p) => (typeof p.rating === "number" && Number.isFinite(p.rating) ? p.rating : null),
                formatValue: (v) => `${v.toFixed(2)} ★`,
            });
        } else if (metric === "ratings") {
            const values = data.series.map((p) => p.ratings).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
            const domain = computeDomain(values, false);
            visuals.push({
                metric,
                colorVar: "var(--b3-theme-success)",
                label: i18n.metricRatings || "Rating Count",
                axis: selected.includes("downloads") && !selected.includes("rating") ? "right" : "left",
                min: domain.min,
                max: domain.max,
                extract: (p) => (typeof p.ratings === "number" && Number.isFinite(p.ratings) ? p.ratings : null),
                formatValue: (v) => formatInt(v),
            });
        }
    }
    return visuals;
}

function buildInteractiveSvg(
    data: ChartDataResponse,
    visuals: MetricVisual[],
    options: ChartRenderOptions,
    i18n: I18nDict,
    stage: HTMLElement,
): {svg: SVGSVGElement; dispose: () => void;} {
    const series = data.series;
    const width = 840;
    const height = Math.max(200, Math.min(640, options.height));
    const hasRightAxis = visuals.some((v) => v.axis === "right");
    const padLeft = 58;
    const padRight = hasRightAxis ? 52 : 20;
    const padTop = 18;
    const padBottom = 34;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const svg = svgEl("svg", {
        class: "sbs-demo-chart-svg",
        viewBox: `0 0 ${width} ${height}`,
        role: "img",
        "aria-label": `${data.package.displayName} trend chart`,
    });

    const minT = series[0]?.timestamp ?? 0;
    const maxT = series[series.length - 1]?.timestamp ?? minT;
    const tSpan = maxT - minT;

    const xOf = (timestamp: number): number => {
        if (tSpan <= 0) {
            return padLeft + plotW / 2;
        }
        return padLeft + ((timestamp - minT) / tSpan) * plotW;
    };

    const yOf = (value: number, visual: MetricVisual): number => {
        const span = visual.max - visual.min || 1;
        const ratio = (value - visual.min) / span;
        return padTop + plotH - ratio * plotH;
    };

    // 定义渐变填充
    const defs = svgEl("defs");
    const gradId = `sbs-demo-area-${++gradientSeq}`;
    const primaryVisual = visuals[0];
    if (options.showArea && primaryVisual) {
        const grad = svgEl("linearGradient", {id: gradId, x1: "0", y1: "0", x2: "0", y2: "1"});
        grad.appendChild(svgEl("stop", {offset: "0%", "stop-color": primaryVisual.colorVar, "stop-opacity": "0.16"}));
        grad.appendChild(svgEl("stop", {offset: "100%", "stop-color": primaryVisual.colorVar, "stop-opacity": "0"}));
        defs.appendChild(grad);
    }
    svg.appendChild(defs);

    // 网格线与 Y 轴刻度（当左侧承载多个不同量纲指标时，使用 0–100% 归一化刻度避免误导）
    const leftVisuals = visuals.filter((v) => v.axis === "left");
    const leftVisual = leftVisuals[0] ?? visuals[0];
    const multiLeftScale = leftVisuals.length > 1;
    const rightVisual = visuals.find((v) => v.axis === "right");
    const yTicks = 4;

    const gridGroup = svgEl("g", {class: "sbs-demo-chart-grid"});
    for (let i = 0; i <= yTicks; i++) {
        const ratio = i / yTicks;
        const y = padTop + plotH - ratio * plotH;
        if (options.showGrid) {
            gridGroup.appendChild(svgEl("line", {
                x1: padLeft,
                y1: y.toFixed(1),
                x2: padLeft + plotW,
                y2: y.toFixed(1),
                class: i === 0 ? "sbs-demo-axis-line" : "sbs-demo-grid-line",
            }));
        } else if (i === 0) {
            gridGroup.appendChild(svgEl("line", {
                x1: padLeft,
                y1: y.toFixed(1),
                x2: padLeft + plotW,
                y2: y.toFixed(1),
                class: "sbs-demo-axis-line",
            }));
        }
        if (leftVisual) {
            const txt = svgEl("text", {
                x: padLeft - 8,
                y: (y + 4).toFixed(1),
                "text-anchor": "end",
                class: "sbs-demo-axis-text",
            });
            if (multiLeftScale) {
                txt.textContent = `${Math.round(ratio * 100)}%`;
            } else {
                const tickVal = leftVisual.min + ratio * (leftVisual.max - leftVisual.min);
                txt.textContent = leftVisual.metric === "rating" ? tickVal.toFixed(1) : formatCompact(tickVal);
            }
            gridGroup.appendChild(txt);
        }
        if (rightVisual) {
            const tickVal = rightVisual.min + ratio * (rightVisual.max - rightVisual.min);
            const txt = svgEl("text", {
                x: padLeft + plotW + 8,
                y: (y + 4).toFixed(1),
                "text-anchor": "start",
                class: "sbs-demo-axis-text sbs-demo-axis-text--right",
            });
            txt.textContent = rightVisual.metric === "rating" ? tickVal.toFixed(1) : formatCompact(tickVal);
            gridGroup.appendChild(txt);
        }
    }

    // X 轴日期刻度
    const xTickCount = Math.min(6, Math.max(2, series.length));
    for (let i = 0; i < xTickCount; i++) {
        const ratio = xTickCount === 1 ? 0.5 : i / (xTickCount - 1);
        const ts = minT + ratio * tSpan;
        const x = padLeft + ratio * plotW;
        const txt = svgEl("text", {
            x: x.toFixed(1),
            y: (height - 10).toFixed(1),
            "text-anchor": i === 0 ? "start" : i === xTickCount - 1 ? "end" : "middle",
            class: "sbs-demo-axis-text",
        });
        txt.textContent = formatAxisDate(ts, data.summary.spanDays);
        gridGroup.appendChild(txt);
    }
    svg.appendChild(gridGroup);

    // 绘制各指标路径（严格在缺失值处断开，不跨越 rating 空白）
    const seriesGroup = svgEl("g", {class: "sbs-demo-chart-series"});
    for (let idx = 0; idx < visuals.length; idx++) {
        const visual = visuals[idx];
        const segments: Array<Array<{x: number; y: number; synthetic: boolean;}>> = [];
        let currentSeg: Array<{x: number; y: number; synthetic: boolean;}> = [];

        for (const point of series) {
            const val = visual.extract(point);
            if (val === null) {
                if (currentSeg.length > 0) {
                    segments.push(currentSeg);
                    currentSeg = [];
                }
                continue;
            }
            currentSeg.push({
                x: xOf(point.timestamp),
                y: yOf(val, visual),
                synthetic: point.synthetic,
            });
        }
        if (currentSeg.length > 0) {
            segments.push(currentSeg);
        }

        // 面积渐变仅作用于主系列
        if (options.showArea && idx === 0) {
            const baseY = padTop + plotH;
            for (const seg of segments) {
                if (seg.length < 2) {
                    continue;
                }
                const pathParts = seg.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
                pathParts.push(`L${seg[seg.length - 1].x.toFixed(1)},${baseY.toFixed(1)}`);
                pathParts.push(`L${seg[0].x.toFixed(1)},${baseY.toFixed(1)}Z`);
                seriesGroup.appendChild(svgEl("path", {
                    d: pathParts.join(" "),
                    fill: `url(#${gradId})`,
                    stroke: "none",
                }));
            }
        }

        for (const seg of segments) {
            if (seg.length >= 2) {
                const d = seg.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
                seriesGroup.appendChild(svgEl("path", {
                    d,
                    fill: "none",
                    stroke: visual.colorVar,
                    "stroke-width": idx === 0 ? 2.4 : 2,
                    "stroke-linecap": "round",
                    "stroke-linejoin": "round",
                    ...(visual.metric === "ratings" ? {"stroke-dasharray": "4 3"} : {}),
                }));
            } else if (seg.length === 1) {
                seriesGroup.appendChild(svgEl("circle", {
                    cx: seg[0].x.toFixed(1),
                    cy: seg[0].y.toFixed(1),
                    r: 3.2,
                    fill: visual.colorVar,
                }));
            }
        }
    }
    svg.appendChild(seriesGroup);

    // 交互悬停准星与高亮点
    const hoverGroup = svgEl("g", {class: "sbs-demo-chart-hover", style: "display:none"});
    const crosshair = svgEl("line", {
        x1: padLeft,
        y1: padTop,
        x2: padLeft,
        y2: padTop + plotH,
        class: "sbs-demo-crosshair",
    });
    hoverGroup.appendChild(crosshair);

    const hoverDots = visuals.map((visual) => {
        const dot = svgEl("circle", {
            cx: 0,
            cy: 0,
            r: 4.2,
            fill: visual.colorVar,
            stroke: "var(--b3-theme-background)",
            "stroke-width": 2,
            style: "display:none",
        });
        hoverGroup.appendChild(dot);
        return dot;
    });
    svg.appendChild(hoverGroup);

    // 思源风格悬浮 Tooltip
    const tooltip = el("div", "sbs-demo-tooltip");
    tooltip.style.display = "none";
    stage.appendChild(tooltip);

    // 透明交互热区
    const overlay = svgEl("rect", {
        x: padLeft,
        y: padTop,
        width: plotW,
        height: plotH,
        fill: "transparent",
        class: "sbs-demo-chart-overlay",
    });
    svg.appendChild(overlay);

    const xs = series.map((pt) => xOf(pt.timestamp));

    const findNearestIndex = (svgX: number): number => {
        if (xs.length === 0) {
            return -1;
        }
        let lo = 0;
        let hi = xs.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (xs[mid] < svgX) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        if (lo > 0 && Math.abs(xs[lo - 1] - svgX) < Math.abs(xs[lo] - svgX)) {
            return lo - 1;
        }
        return lo;
    };

    const onPointerMove = (event: PointerEvent): void => {
        if (series.length === 0) {
            return;
        }
        const rect = svg.getBoundingClientRect();
        if (rect.width <= 0) {
            return;
        }
        const svgX = ((event.clientX - rect.left) / rect.width) * width;
        const idx = findNearestIndex(svgX);
        if (idx < 0) {
            return;
        }
        const point = series[idx];
        const px = xs[idx];
        hoverGroup.style.display = "";
        crosshair.setAttribute("x1", px.toFixed(1));
        crosshair.setAttribute("x2", px.toFixed(1));

        tooltip.replaceChildren();
        const head = el("div", "sbs-demo-tooltip-date", formatDateOnly(point.timestamp));
        if (point.synthetic) {
            head.appendChild(el("span", "sbs-demo-tooltip-tag", i18n.baselineTag || "Baseline"));
        }
        tooltip.appendChild(head);

        visuals.forEach((visual, vIdx) => {
            const val = visual.extract(point);
            const dot = hoverDots[vIdx];
            if (val === null) {
                dot.style.display = "none";
                return;
            }
            dot.style.display = "";
            dot.setAttribute("cx", px.toFixed(1));
            dot.setAttribute("cy", yOf(val, visual).toFixed(1));

            const row = el("div", "sbs-demo-tooltip-row");
            const dotSpan = el("span", "sbs-demo-legend-dot");
            dotSpan.style.backgroundColor = visual.colorVar;
            row.appendChild(dotSpan);
            row.appendChild(el("span", "sbs-demo-tooltip-name", visual.label));
            row.appendChild(el("span", "sbs-demo-tooltip-val", visual.formatValue(val)));
            tooltip.appendChild(row);
        });

        tooltip.style.display = "block";
        const stageRect = stage.getBoundingClientRect();
        const tipWidth = tooltip.offsetWidth || 180;
        const relX = event.clientX - stageRect.left;
        const relY = event.clientY - stageRect.top;
        const left = relX + 14 + tipWidth > stageRect.width
            ? Math.max(8, relX - tipWidth - 14)
            : Math.min(stageRect.width - tipWidth - 8, relX + 14);
        const top = Math.max(8, Math.min(stageRect.height - (tooltip.offsetHeight || 80) - 8, relY - 16));
        tooltip.style.left = `${left}px`;
        tooltip.style.top = `${top}px`;
    };

    const onPointerLeave = (): void => {
        hoverGroup.style.display = "none";
        tooltip.style.display = "none";
    };

    overlay.addEventListener("pointermove", onPointerMove);
    overlay.addEventListener("pointerleave", onPointerLeave);

    return {
        svg,
        dispose: () => {
            overlay.removeEventListener("pointermove", onPointerMove);
            overlay.removeEventListener("pointerleave", onPointerLeave);
        },
    };
}
