/**
 * 通用格式化、语言解析、DOM/SVG 安全构造与思源原生图标工具。
 */
import type {ApiLanguage, I18nDict, LocalizedField, PackageType} from "./types";

const SVG_NS = "http://www.w3.org/2000/svg";
const XLINK_NS = "http://www.w3.org/1999/xlink";

/** 根据设置项与宿主当前语言，确定实际展示语言（zh 或 en）。 */
export function resolveUiLanguage(pref: ApiLanguage, hostLang?: string): "zh" | "en" {
    if (pref === "zh" || pref === "en") {
        return pref;
    }
    const raw = (hostLang || document.documentElement.lang || navigator.language || "en").toLowerCase();
    return raw.startsWith("zh") ? "zh" : "en";
}

/** 从结构化 API 的双语字段中按偏好语言挑选文本。 */
export function pickLocalizedText(
    field: LocalizedField | undefined,
    fallback: string | null | undefined,
    lang: "zh" | "en",
): string {
    const primary = lang === "zh" ? field?.zh : field?.en;
    const secondary = lang === "zh" ? field?.en : field?.zh;
    return (primary && primary.trim()) || (secondary && secondary.trim()) || (fallback && fallback.trim()) || "";
}

/** 格式化带千分位的整数。 */
export function formatInt(value: number | null | undefined): string {
    if (typeof value !== "number" || !Number.isFinite(value)) {
        return "—";
    }
    return Math.round(value).toLocaleString("en-US");
}

/** 紧凑数字格式化（用于坐标轴刻度与空间受限标签）。 */
export function formatCompact(value: number): string {
    if (!Number.isFinite(value)) {
        return "0";
    }
    const abs = Math.abs(value);
    if (abs >= 1_000_000) {
        return `${(value / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`;
    }
    if (abs >= 1_000) {
        return `${(value / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
    }
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** 格式化带正负号的增量。 */
export function formatSignedInt(value: number | null | undefined): string {
    if (typeof value !== "number" || !Number.isFinite(value)) {
        return "";
    }
    const rounded = Math.round(value);
    if (rounded === 0) {
        return "0";
    }
    return `${rounded > 0 ? "+" : ""}${rounded.toLocaleString("en-US")}`;
}

/** 格式化百分比份额（0..1 -> "42.3%"）。 */
export function formatPercent(ratio: number | null | undefined): string {
    if (typeof ratio !== "number" || !Number.isFinite(ratio)) {
        return "0%";
    }
    const pct = ratio * 100;
    return pct >= 10 ? `${pct.toFixed(1)}%` : `${pct.toFixed(2)}%`;
}

/** 格式化时间戳为 YYYY-MM-DD HH:mm（本地时区）。 */
export function formatDateTime(ms: number | null | undefined): string {
    if (typeof ms !== "number" || !Number.isFinite(ms)) {
        return "—";
    }
    const d = new Date(ms);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const h = String(d.getHours()).padStart(2, "0");
    const min = String(d.getMinutes()).padStart(2, "0");
    return `${y}-${m}-${day} ${h}:${min}`;
}

/** 格式化 X 轴刻度标签，按时间跨度自动选择粒度。 */
export function formatAxisDate(ms: number, spanDays: number): string {
    const d = new Date(ms);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    if (spanDays >= 260) {
        return `${y}-${m}`;
    }
    return `${m}-${day}`;
}

/** 格式化单个时间点为 YYYY-MM-DD。 */
export function formatDateOnly(ms: number): string {
    const d = new Date(ms);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

/** 将集市包类型映射为本地化标签。 */
export function packageTypeLabel(type: PackageType | null | undefined, i18n: I18nDict): string {
    switch (type) {
        case "plugins":
            return i18n.typePlugins || "Plugins";
        case "themes":
            return i18n.typeThemes || "Themes";
        case "widgets":
            return i18n.typeWidgets || "Widgets";
        case "icons":
            return i18n.typeIcons || "Icons";
        case "templates":
            return i18n.typeTemplates || "Templates";
        default:
            return "Package";
    }
}

/** 将集市包类型映射为思源内置 SVG 图标 ID。 */
export function packageTypeIconId(type: PackageType | null | undefined): string {
    switch (type) {
        case "plugins":
            return "iconPlugin";
        case "themes":
            return "iconTheme";
        case "widgets":
            return "iconLayout";
        case "icons":
            return "iconEmoji";
        case "templates":
            return "iconCode";
        default:
            return "iconBazaar";
    }
}

/** 创建引用思源内置 symbol 精灵的 SVG 图标节点（不向 svg 写入 textContent）。 */
export function createSiYuanIcon(iconId: string, className = ""): SVGSVGElement {
    const svg = document.createElementNS(SVG_NS, "svg");
    if (className) {
        svg.setAttribute("class", className);
    }
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS(SVG_NS, "use");
    use.setAttribute("href", `#${iconId}`);
    use.setAttributeNS(XLINK_NS, "xlink:href", `#${iconId}`);
    svg.appendChild(use);
    return svg;
}

/** 创建带类名与纯文本内容的 HTML 元素。 */
export function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className?: string,
    text?: string,
): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (className) {
        node.className = className;
    }
    if (text !== undefined) {
        node.textContent = text;
    }
    return node;
}

/** 创建 SVG 命名空间节点并批量写入属性。 */
export function svgEl<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) {
        node.setAttribute(key, String(value));
    }
    return node;
}

/** 校验并规范化外部 http/https URL；非 http(s) 协议一律返回 null。 */
export function normalizeSafeHttpUrl(raw: string | null | undefined): string | null {
    if (!raw || typeof raw !== "string") {
        return null;
    }
    try {
        const parsed = new URL(raw.trim());
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
            return parsed.toString();
        }
    } catch {
        // 非法 URL
    }
    return null;
}

/** 安全外部链接：仅允许 http/https，交由浏览器或宿主外链通道打开。 */
export function createExternalLink(href: string, className: string, text: string): HTMLAnchorElement {
    const anchor = el("a", className, text);
    const safeUrl = normalizeSafeHttpUrl(href);
    if (safeUrl) {
        anchor.href = safeUrl;
    }
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    return anchor;
}

/** 构造仅包含数字序列的紧凑 SVG Sparkline（完全使用思源主题色变量）。 */
export function createSparklineSvg(values: number[] | null | undefined, strokeVar = "var(--b3-theme-primary)"): SVGSVGElement | null {
    if (!values || values.length < 2) {
        return null;
    }
    const clean = values.filter((v) => typeof v === "number" && Number.isFinite(v));
    if (clean.length < 2) {
        return null;
    }
    const width = 84;
    const height = 24;
    const padX = 2;
    const padY = 3;
    let min = clean[0];
    let max = clean[0];
    for (const v of clean) {
        if (v < min) min = v;
        if (v > max) max = v;
    }
    const span = max - min || 1;
    const coords = clean.map((v, index) => {
        const x = padX + (index / (clean.length - 1)) * (width - padX * 2);
        const y = height - padY - ((v - min) / span) * (height - padY * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const svg = svgEl("svg", {
        class: "sbs-demo-sparkline",
        viewBox: `0 0 ${width} ${height}`,
        width,
        height,
        "aria-hidden": "true",
    });
    svg.appendChild(svgEl("polyline", {
        fill: "none",
        stroke: strokeVar,
        "stroke-width": 1.6,
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        points: coords.join(" "),
    }));
    return svg;
}
