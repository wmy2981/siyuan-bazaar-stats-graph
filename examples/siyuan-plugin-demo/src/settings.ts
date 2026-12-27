/**
 * 插件设置默认值、归一化校验以及带超时和落盘核对的持久化封装。
 */
import {fetchSyncPost, type Plugin} from "siyuan";
import {logDebug, logError, logWarn} from "./logger";
import type {
    ApiLanguage,
    ChartRange,
    DeveloperHideKey,
    DeveloperLayout,
    DeveloperSort,
    Metric,
    PackageType,
    PluginSettings,
    ViewMode,
} from "./types";

export const SETTINGS_STORAGE = "settings.json";
export const DEFAULT_API_BASE_URL = "https://siyuan-bazaar-stats-graph.sr1.cc.cd";

export const ALL_METRICS: readonly Metric[] = ["downloads", "rating", "ratings"];
export const ALL_PACKAGE_TYPES: readonly PackageType[] = ["plugins", "themes", "widgets", "icons", "templates"];
export const ALL_RANGES: readonly ChartRange[] = ["30d", "90d", "1y", "all", "custom"];
export const ALL_LANGUAGES: readonly ApiLanguage[] = ["auto", "zh", "en"];
export const ALL_DEVELOPER_SORTS: readonly DeveloperSort[] = [
    "downloads",
    "rating",
    "ratings",
    "delta24h",
    "updated",
    "name",
];
export const ALL_DEVELOPER_LAYOUTS: readonly DeveloperLayout[] = ["full", "compact"];
export const ALL_DEVELOPER_HIDE_KEYS: readonly DeveloperHideKey[] = [
    "avatar",
    "rating",
    "delta",
    "types",
    "packages",
    "sparklines",
    "title",
    "updated",
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const REPO_RE = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
const OWNER_RE = /^[A-Za-z0-9._-]+$/;
const LOAD_TIMEOUT_MS = 6000;

export const DEFAULT_SETTINGS: Readonly<PluginSettings> = {
    apiBaseUrl: DEFAULT_API_BASE_URL,
    defaultView: "chart",
    lang: "auto",
    requestTimeoutMs: 15000,
    cacheTtlSec: 300,
    enableDebugLog: false,

    chartRepo: "wmy2981/ai-title-siyuan",
    chartMetrics: ["downloads", "rating", "ratings"],
    chartRange: "all",
    chartStart: "",
    chartEnd: "",
    chartHeight: 320,
    chartShowTitle: true,
    chartShowLegend: true,
    chartShowGrid: true,
    chartShowArea: true,
    chartShowUpdated: true,
    chartShowDelta: true,
    chartShowDistribution: true,

    developerOwner: "wmy2981",
    developerTypes: [],
    developerSort: "downloads",
    developerLimit: 0,
    developerLayout: "full",
    developerCustomName: "",
    developerShowIcons: true,
    developerHide: [],
};

/** 创建一份新的默认设置深拷贝，避免共享可变数组引用。 */
export function cloneDefaultSettings(): PluginSettings {
    return {
        ...DEFAULT_SETTINGS,
        chartMetrics: [...DEFAULT_SETTINGS.chartMetrics],
        developerTypes: [...DEFAULT_SETTINGS.developerTypes],
        developerHide: [...DEFAULT_SETTINGS.developerHide],
    };
}

/** 校验并规范化 API 基址，仅允许 http/https 协议并去除尾部斜杠。 */
export function normalizeApiBaseUrl(raw: unknown): string {
    if (typeof raw !== "string") {
        return DEFAULT_API_BASE_URL;
    }
    const trimmed = raw.trim().replace(/\/+$/, "");
    if (!trimmed) {
        return DEFAULT_API_BASE_URL;
    }
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return DEFAULT_API_BASE_URL;
        }
        return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "");
    } catch {
        return DEFAULT_API_BASE_URL;
    }
}

/** 校验 YYYY-MM-DD 格式的合法日历日期，非法时返回空串。 */
export function normalizeIsoDate(raw: unknown): string {
    if (typeof raw !== "string") {
        return "";
    }
    const trimmed = raw.trim();
    if (!ISO_DATE_RE.test(trimmed)) {
        return "";
    }
    const [year, month, day] = trimmed.split("-").map(Number);
    const utc = Date.UTC(year, month - 1, day);
    if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0, 10) !== trimmed) {
        return "";
    }
    return trimmed;
}

/** 规范化 owner/repo 目标，支持粘贴完整 GitHub 链接。 */
export function normalizeRepoTarget(raw: unknown, fallback = DEFAULT_SETTINGS.chartRepo): string {
    if (typeof raw !== "string") {
        return fallback;
    }
    let cleaned = raw.trim();
    if (cleaned.startsWith("https://github.com/") || cleaned.startsWith("http://github.com/")) {
        cleaned = cleaned.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "");
        const parts = cleaned.split("/").filter(Boolean);
        if (parts.length >= 2) {
            cleaned = `${parts[0]}/${parts[1]}`;
        }
    }
    cleaned = cleaned.replace(/^\/+|\/+$/g, "");
    return REPO_RE.test(cleaned) ? cleaned : fallback;
}

/** 规范化开发者 owner 目标，支持粘贴 GitHub 个人主页链接或 owner/repo。 */
export function normalizeOwnerTarget(raw: unknown, fallback = DEFAULT_SETTINGS.developerOwner): string {
    if (typeof raw !== "string") {
        return fallback;
    }
    let cleaned = raw.trim();
    if (cleaned.startsWith("https://github.com/") || cleaned.startsWith("http://github.com/")) {
        cleaned = cleaned.replace(/^https?:\/\/github\.com\//i, "");
    }
    cleaned = cleaned.replace(/^@+/, "").split("/").filter(Boolean)[0] ?? "";
    return OWNER_RE.test(cleaned) ? cleaned : fallback;
}

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
    const num = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
    if (!Number.isFinite(num)) {
        return fallback;
    }
    return Math.min(max, Math.max(min, Math.round(num)));
}

function pickEnum<T extends string>(raw: unknown, allowed: readonly T[], fallback: T): T {
    return typeof raw === "string" && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

function pickEnumList<T extends string>(raw: unknown, allowed: readonly T[]): T[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const selected = new Set(raw.filter((item): item is T => typeof item === "string" && (allowed as readonly string[]).includes(item)));
    return allowed.filter((item) => selected.has(item));
}

function pickBool(raw: unknown, fallback: boolean): boolean {
    return typeof raw === "boolean" ? raw : fallback;
}

/**
 * 归一化任意来源的配置对象：
 * 缺失或非法字段回退默认值，未知或废弃字段直接丢弃，不写回持久化文件。
 */
export function normalizeSettings(raw: unknown): PluginSettings {
    const src = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const metrics = pickEnumList(src.chartMetrics, ALL_METRICS);
    const chartRange = pickEnum(src.chartRange, ALL_RANGES, DEFAULT_SETTINGS.chartRange);
    let chartStart = normalizeIsoDate(src.chartStart);
    let chartEnd = normalizeIsoDate(src.chartEnd);
    if (chartStart && chartEnd && chartStart > chartEnd) {
        const swap = chartStart;
        chartStart = chartEnd;
        chartEnd = swap;
    }
    const customName = typeof src.developerCustomName === "string"
        ? src.developerCustomName.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 60)
        : DEFAULT_SETTINGS.developerCustomName;

    return {
        apiBaseUrl: normalizeApiBaseUrl(src.apiBaseUrl),
        defaultView: pickEnum<ViewMode>(src.defaultView, ["chart", "developer"], DEFAULT_SETTINGS.defaultView),
        lang: pickEnum(src.lang, ALL_LANGUAGES, DEFAULT_SETTINGS.lang),
        requestTimeoutMs: clampInt(src.requestTimeoutMs, DEFAULT_SETTINGS.requestTimeoutMs, 3000, 60000),
        cacheTtlSec: clampInt(src.cacheTtlSec, DEFAULT_SETTINGS.cacheTtlSec, 0, 3600),
        enableDebugLog: pickBool(src.enableDebugLog, DEFAULT_SETTINGS.enableDebugLog),

        chartRepo: normalizeRepoTarget(src.chartRepo, DEFAULT_SETTINGS.chartRepo),
        chartMetrics: metrics.length > 0 ? metrics : [...DEFAULT_SETTINGS.chartMetrics],
        chartRange,
        chartStart,
        chartEnd,
        chartHeight: clampInt(src.chartHeight, DEFAULT_SETTINGS.chartHeight, 200, 640),
        chartShowTitle: pickBool(src.chartShowTitle, DEFAULT_SETTINGS.chartShowTitle),
        chartShowLegend: pickBool(src.chartShowLegend, DEFAULT_SETTINGS.chartShowLegend),
        chartShowGrid: pickBool(src.chartShowGrid, DEFAULT_SETTINGS.chartShowGrid),
        chartShowArea: pickBool(src.chartShowArea, DEFAULT_SETTINGS.chartShowArea),
        chartShowUpdated: pickBool(src.chartShowUpdated, DEFAULT_SETTINGS.chartShowUpdated),
        chartShowDelta: pickBool(src.chartShowDelta, DEFAULT_SETTINGS.chartShowDelta),
        chartShowDistribution: pickBool(src.chartShowDistribution, DEFAULT_SETTINGS.chartShowDistribution),

        developerOwner: normalizeOwnerTarget(src.developerOwner, DEFAULT_SETTINGS.developerOwner),
        developerTypes: pickEnumList(src.developerTypes, ALL_PACKAGE_TYPES),
        developerSort: pickEnum(src.developerSort, ALL_DEVELOPER_SORTS, DEFAULT_SETTINGS.developerSort),
        developerLimit: clampInt(src.developerLimit, DEFAULT_SETTINGS.developerLimit, 0, 100),
        developerLayout: pickEnum(src.developerLayout, ALL_DEVELOPER_LAYOUTS, DEFAULT_SETTINGS.developerLayout),
        developerCustomName: customName,
        developerShowIcons: pickBool(src.developerShowIcons, DEFAULT_SETTINGS.developerShowIcons),
        developerHide: pickEnumList(src.developerHide, ALL_DEVELOPER_HIDE_KEYS),
    };
}

let writeQueue: Promise<void> = Promise.resolve();

/**
 * 从思源插件存储读取配置。
 * 对 loadData 增加超时保护，避免负错误码导致 Promise 永不兑现。
 */
export async function loadSettings(plugin: Plugin): Promise<PluginSettings> {
    // 清除旧内存缓存，防止跨设备删除后回退旧值
    if (plugin.data && SETTINGS_STORAGE in plugin.data) {
        delete plugin.data[SETTINGS_STORAGE];
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        const timeoutPromise = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("loadData timeout")), LOAD_TIMEOUT_MS);
        });
        const raw = await Promise.race([plugin.loadData(SETTINGS_STORAGE), timeoutPromise]);
        if (typeof raw === "string") {
            const trimmed = raw.trim();
            if (!trimmed) {
                return cloneDefaultSettings();
            }
            return normalizeSettings(JSON.parse(trimmed));
        }
        return normalizeSettings(raw);
    } catch (error) {
        logWarn("读取配置失败，已回退默认配置", error);
        return cloneDefaultSettings();
    } finally {
        if (timer !== undefined) {
            clearTimeout(timer);
        }
    }
}

/**
 * 串行写入配置并通过内核文件读取接口核对落盘，避免并发写盘竞态与静默写盘失败。
 */
export function saveSettings(plugin: Plugin, next: PluginSettings): Promise<PluginSettings> {
    const normalized = normalizeSettings(next);
    const task = writeQueue.then(async () => {
        await plugin.saveData(SETTINGS_STORAGE, normalized);
        // 直接从磁盘读回核对，避免仅依赖内存缓存掩盖落盘失败
        try {
            const diskPath = `/data/storage/petal/${plugin.name}/${SETTINGS_STORAGE}`;
            const verified = await fetchSyncPost("/api/file/getFile", {path: diskPath});
            // getFile 成功返回文件 JSON 内容本身；仅当返回标准错误结构（code !== 0）时判定落盘异常
            if (
                verified
                && typeof verified === "object"
                && "code" in verified
                && typeof (verified as {code?: unknown;}).code === "number"
                && (verified as {code: number;}).code !== 0
            ) {
                const msg = (verified as {msg?: string;}).msg || `code ${(verified as {code: number;}).code}`;
                throw new Error(`disk verification failed: ${msg}`);
            }
        } catch (error) {
            logError("配置落盘核对失败", error);
            throw error;
        }
        logDebug("配置已保存并核对落盘");
        return normalized;
    });
    writeQueue = task.then(
        () => undefined,
        () => undefined,
    );
    return task;
}
