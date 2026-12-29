/**
 * 结构化 JSON 数据 API 客户端。
 * 遵循思源安全规范：所有第三方 HTTP 请求一律经内核 /api/network/forwardProxy 发出，
 * 并显式检查内核返回码（含正数错误码）与上游 REST HTTP 状态码。
 */
import {fetchSyncPost} from "siyuan";
import {normalizeSafeHttpUrl} from "./format";
import {logDebug, logWarn} from "./logger";
import {normalizeApiBaseUrl, normalizeIsoDate, normalizeOwnerTarget, normalizeRepoTarget} from "./settings";
import type {
    ApiLanguage,
    ChartDataResponse,
    ChartRange,
    DeveloperDataResponse,
    DeveloperSort,
    ErrorDataResponse,
    Metric,
    PackageType,
} from "./types";

export interface ChartQueryParams {
    apiBaseUrl: string;
    repo: string;
    metrics: Metric[];
    range: ChartRange;
    start?: string;
    end?: string;
    lang: ApiLanguage;
}

export interface DeveloperQueryParams {
    apiBaseUrl: string;
    owner: string;
    types: PackageType[];
    sort: DeveloperSort;
    limit: number;
    lang: ApiLanguage;
}

export interface ApiFetchResult<T> {
    data: T;
    url: string;
    fromCache: boolean;
    elapsedMs: number;
}

/** 带有结构化错误信封的 API 异常。 */
export class BazaarApiError extends Error {
    readonly status: number;
    readonly code: string;
    readonly hint: string;
    readonly localized?: {
        en: { message: string; hint: string; };
        zh: { message: string; hint: string; };
    };
    readonly url: string;

    constructor(options: {
        message: string;
        status: number;
        code: string;
        hint?: string;
        localized?: {
            en: { message: string; hint: string; };
            zh: { message: string; hint: string; };
        };
        url: string;
    }) {
        super(options.message);
        this.name = "BazaarApiError";
        this.status = options.status;
        this.code = options.code;
        this.hint = options.hint ?? "";
        this.localized = options.localized;
        this.url = options.url;
    }
}

interface ForwardProxyResponse {
    code: number;
    msg: string;
    data: {
        body: string;
        bodyEncoding?: string;
        contentType?: string;
        elapsed?: number;
        headers?: Record<string, string[] | null> | null;
        status: number;
        url: string;
    } | null;
}

interface CacheEntry<T> {
    expiresAt: number;
    data: T;
}

const MAX_RESPONSE_CACHE_ENTRIES = 100;
const MAX_IMAGE_CACHE_ENTRIES = 100;
const IMAGE_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_IMAGE_BASE64_CHARS = 512 * 1024;
const ALLOWED_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

const responseCache = new Map<string, CacheEntry<ChartDataResponse | DeveloperDataResponse>>();
const imageCache = new Map<string, CacheEntry<string>>();
const inFlightImages = new Map<string, Promise<string | null>>();

function getLruCache<T>(cache: Map<string, CacheEntry<T>>, key: string, now: number): T | undefined {
    const entry = cache.get(key);
    if (!entry) {
        return undefined;
    }
    if (entry.expiresAt <= now) {
        cache.delete(key);
        return undefined;
    }
    // Refresh insertion order for LRU eviction.
    cache.delete(key);
    cache.set(key, entry);
    return entry.data;
}

function setLruCache<T>(cache: Map<string, CacheEntry<T>>, key: string, data: T, expiresAt: number, maxEntries: number): void {
    const now = Date.now();
    for (const [entryKey, entry] of cache) {
        if (entry.expiresAt <= now) {
            cache.delete(entryKey);
        }
    }
    cache.delete(key);
    cache.set(key, {data, expiresAt});
    while (cache.size > maxEntries) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey === undefined) {
            break;
        }
        cache.delete(oldestKey);
    }
}

export function clearApiCache(): void {
    responseCache.clear();
    imageCache.clear();
    inFlightImages.clear();
}

function extractImageMime(data: NonNullable<ForwardProxyResponse["data"]>): string | null {
    const headerType = data.contentType
        || data.headers?.["Content-Type"]?.[0]
        || data.headers?.["content-type"]?.[0]
        || "";
    const mime = headerType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
    return ALLOWED_IMAGE_MIMES.has(mime) ? mime : null;
}

/**
 * 经思源内核 /api/network/forwardProxy 安全拉取远程位图并转为 data URI。
 * 仅允许 http/https 协议与安全位图 MIME 类型，避免绕过思源代理与协议注入。
 */
export async function loadProxiedImageDataUri(rawUrl: string | null | undefined, timeoutMs = 8000): Promise<string | null> {
    const safeUrl = normalizeSafeHttpUrl(rawUrl);
    if (!safeUrl) {
        return null;
    }
    const cached = getLruCache(imageCache, safeUrl, Date.now());
    if (cached) {
        return cached;
    }
    const pending = inFlightImages.get(safeUrl);
    if (pending) {
        return pending;
    }
    const task = (async (): Promise<string | null> => {
        try {
            const proxyRes = (await fetchSyncPost("/api/network/forwardProxy", {
                url: safeUrl,
                method: "GET",
                timeout: Math.max(3000, Math.min(30000, timeoutMs)),
                headers: [{Accept: "image/png, image/jpeg, image/webp, image/gif, image/*"}],
                payloadEncoding: "text",
                responseEncoding: "base64",
            })) as unknown as ForwardProxyResponse;
            if (!proxyRes || proxyRes.code !== 0 || !proxyRes.data) {
                return null;
            }
            if (proxyRes.data.status < 200 || proxyRes.data.status >= 300) {
                return null;
            }
            const mime = extractImageMime(proxyRes.data);
            if (!mime) {
                return null;
            }
            const rawBody = (proxyRes.data.body ?? "").replace(/\s+/g, "");
            if (!rawBody || rawBody.length > MAX_IMAGE_BASE64_CHARS || !/^[A-Za-z0-9+/]+=*$/.test(rawBody)) {
                return null;
            }
            const dataUri = `data:${mime};base64,${rawBody}`;
            setLruCache(imageCache, safeUrl, dataUri, Date.now() + IMAGE_CACHE_TTL_MS, MAX_IMAGE_CACHE_ENTRIES);
            return dataUri;
        } catch {
            return null;
        } finally {
            inFlightImages.delete(safeUrl);
        }
    })();
    inFlightImages.set(safeUrl, task);
    return task;
}

/** 构造 GET /api/data/chart/{owner}/{repo} 请求地址。 */
export function buildChartDataUrl(params: ChartQueryParams): string {
    const base = normalizeApiBaseUrl(params.apiBaseUrl);
    const repo = normalizeRepoTarget(params.repo, "");
    if (!repo) {
        throw new BazaarApiError({
            message: "Invalid package repository format, expected owner/repo",
            status: 400,
            code: "invalidClientRepo",
            hint: "Example: wmy2981/ai-title-siyuan",
            url: base,
        });
    }
    const [owner, name] = repo.split("/");
    const url = new URL(`${base}/api/data/chart/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`);
    const metrics = params.metrics.length > 0 ? params.metrics : (["downloads", "rating", "ratings"] as Metric[]);
    url.searchParams.set("metrics", metrics.join(","));

    const start = normalizeIsoDate(params.start);
    const end = normalizeIsoDate(params.end);
    if (params.range === "custom" && (start || end)) {
        if (start) {
            url.searchParams.set("start", start);
        }
        if (end) {
            url.searchParams.set("end", end);
        }
    } else if (params.range !== "all" && params.range !== "custom") {
        url.searchParams.set("range", params.range);
    }

    if (params.lang !== "auto") {
        url.searchParams.set("lang", params.lang);
    }
    return url.toString();
}

/** 构造 GET /api/data/developer/{owner} 请求地址。 */
export function buildDeveloperDataUrl(params: DeveloperQueryParams): string {
    const base = normalizeApiBaseUrl(params.apiBaseUrl);
    const owner = normalizeOwnerTarget(params.owner, "");
    if (!owner) {
        throw new BazaarApiError({
            message: "Invalid GitHub owner name",
            status: 400,
            code: "invalidClientOwner",
            hint: "Example: wmy2981",
            url: base,
        });
    }
    const url = new URL(`${base}/api/data/developer/${encodeURIComponent(owner)}`);
    if (params.types.length > 0) {
        url.searchParams.set("type", params.types.join(","));
    }
    if (params.sort && params.sort !== "downloads") {
        url.searchParams.set("sort", params.sort);
    }
    if (params.limit > 0) {
        url.searchParams.set("limit", String(Math.min(100, Math.max(1, Math.round(params.limit)))));
    }
    if (params.lang !== "auto") {
        url.searchParams.set("lang", params.lang);
    }
    return url.toString();
}

function isErrorDataResponse(value: unknown): value is ErrorDataResponse {
    if (!value || typeof value !== "object") {
        return false;
    }
    const record = value as Record<string, unknown>;
    return Boolean(record.error && typeof record.error === "object");
}

/**
 * 经思源内核 /api/network/forwardProxy 请求 JSON 数据。
 */
async function requestJsonViaProxy<T extends ChartDataResponse | DeveloperDataResponse>(
    url: string,
    options: {
        expectedKind: T["kind"];
        timeoutMs: number;
        cacheTtlSec: number;
        forceRefresh?: boolean;
        acceptLanguage: "zh" | "en";
    },
): Promise<ApiFetchResult<T>> {
    const now = Date.now();
    if (!options.forceRefresh && options.cacheTtlSec > 0) {
        const cached = getLruCache(responseCache, url, now);
        if (cached && cached.kind === options.expectedKind) {
            logDebug(`命中内存缓存: ${url}`);
            return {
                data: cached as T,
                url,
                fromCache: true,
                elapsedMs: 0,
            };
        }
    }

    const startedAt = performance.now();
    let proxyRes: ForwardProxyResponse;
    try {
        proxyRes = (await fetchSyncPost("/api/network/forwardProxy", {
            url,
            method: "GET",
            timeout: Math.max(3000, Math.min(60000, options.timeoutMs)),
            contentType: "application/json",
            headers: [
                {Accept: "application/json"},
                {"Accept-Language": options.acceptLanguage === "zh" ? "zh-CN,zh;q=0.9,en;q=0.5" : "en-US,en;q=0.9"},
            ],
            payloadEncoding: "text",
            responseEncoding: "text",
        })) as unknown as ForwardProxyResponse;
    } catch (error) {
        throw new BazaarApiError({
            message: error instanceof Error ? error.message : String(error),
            status: 0,
            code: "kernelRequestFailed",
            hint: "Check SiYuan kernel connection or network availability.",
            url,
        });
    }

    // forwardProxy 失败时返回正数或负数错误码，fetchSyncPost 不会 reject，必须显式检查
    if (!proxyRes || proxyRes.code !== 0 || !proxyRes.data) {
        logWarn("forwardProxy 请求失败", proxyRes);
        throw new BazaarApiError({
            message: proxyRes?.msg || `forwardProxy error (code ${proxyRes?.code ?? "unknown"})`,
            status: 0,
            code: `proxyCode_${proxyRes?.code ?? "unknown"}`,
            hint: "Check network settings, proxy configuration, or API base URL.",
            url,
        });
    }

    const httpStatus = proxyRes.data.status;
    const rawBody = proxyRes.data.body ?? "";
    let parsed: unknown;
    try {
        parsed = rawBody ? JSON.parse(rawBody) : null;
    } catch {
        throw new BazaarApiError({
            message: `Invalid JSON response (HTTP ${httpStatus})`,
            status: httpStatus,
            code: "invalidJsonPayload",
            hint: rawBody.slice(0, 160),
            url,
        });
    }

    if (httpStatus < 200 || httpStatus >= 300) {
        if (isErrorDataResponse(parsed)) {
            const err = parsed.error;
            throw new BazaarApiError({
                message: err.message,
                status: err.status || httpStatus,
                code: err.code,
                hint: err.hint,
                localized: err.localized,
                url,
            });
        }
        throw new BazaarApiError({
            message: `Request failed with HTTP ${httpStatus}`,
            status: httpStatus,
            code: "httpError",
            url,
        });
    }

    if (
        !parsed
        || typeof parsed !== "object"
        || (parsed as {kind?: unknown;}).kind !== options.expectedKind
    ) {
        throw new BazaarApiError({
            message: `Unexpected payload kind from ${url}`,
            status: httpStatus,
            code: "unexpectedPayload",
            url,
        });
    }

    const data = parsed as T;
    if (options.cacheTtlSec > 0) {
        setLruCache(responseCache, url, data, Date.now() + options.cacheTtlSec * 1000, MAX_RESPONSE_CACHE_ENTRIES);
    }
    const elapsedMs = Math.round(proxyRes.data.elapsed ?? (performance.now() - startedAt));
    logDebug(`API 请求完成 (${httpStatus}, ${elapsedMs}ms): ${url}`);
    return {
        data,
        url,
        fromCache: false,
        elapsedMs,
    };
}

export async function fetchChartData(
    params: ChartQueryParams,
    options: {
        timeoutMs: number;
        cacheTtlSec: number;
        forceRefresh?: boolean;
        acceptLanguage: "zh" | "en";
    },
): Promise<ApiFetchResult<ChartDataResponse>> {
    const url = buildChartDataUrl(params);
    return requestJsonViaProxy<ChartDataResponse>(url, {
        ...options,
        expectedKind: "chart",
    });
}

export async function fetchDeveloperData(
    params: DeveloperQueryParams,
    options: {
        timeoutMs: number;
        cacheTtlSec: number;
        forceRefresh?: boolean;
        acceptLanguage: "zh" | "en";
    },
): Promise<ApiFetchResult<DeveloperDataResponse>> {
    const url = buildDeveloperDataUrl(params);
    return requestJsonViaProxy<DeveloperDataResponse>(url, {
        ...options,
        expectedKind: "developer",
    });
}
