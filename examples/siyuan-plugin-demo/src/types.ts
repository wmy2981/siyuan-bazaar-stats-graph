/**
 * 结构化数据 API 响应模型与插件配置类型定义。
 * 与服务端 GET /api/data/chart/{owner}/{repo} 和 GET /api/data/developer/{owner} 契约保持一致。
 */

export type Metric = "downloads" | "rating" | "ratings";
export type PackageType = "plugins" | "themes" | "widgets" | "icons" | "templates";
export type ChartRange = "30d" | "90d" | "1y" | "all" | "custom";
export type ApiLanguage = "auto" | "zh" | "en";
export type DeveloperSort = "downloads" | "rating" | "ratings" | "delta24h" | "updated" | "name";
export type DeveloperLayout = "full" | "compact";
export type DeveloperHideKey =
    | "avatar"
    | "rating"
    | "delta"
    | "types"
    | "packages"
    | "sparklines"
    | "title"
    | "updated";
export type ViewMode = "chart" | "developer";

export type RatingDistribution = [number, number, number, number, number];

export interface LocalizedField {
    en: string | null;
    zh: string | null;
}

export interface RatingDetail {
    average: number;
    count: number;
    distribution: RatingDistribution | null;
}

export interface ChartSeriesPoint {
    timestamp: number;
    iso: string;
    synthetic: boolean;
    downloads?: number;
    rating?: number | null;
    ratings?: number | null;
    ratingDistribution?: RatingDistribution | null;
}

export interface MetricRangeStats {
    start: number | null;
    end: number | null;
    delta: number | null;
    deltaPercent: number | null;
    min: number | null;
    max: number | null;
    pointCount: number;
}

export interface DownloadsRangeStats extends MetricRangeStats {
    averagePerDay: number | null;
}

export interface DataMeta {
    source: "detail" | "snapshots" | "summary";
    stale: boolean;
    upstreamSchema: number;
    fetchedAt: string;
    lastUpdated: number | null;
    lastUpdatedIso: string | null;
    summaryPublishedAt: number | null;
    summaryPublishedAtIso: string | null;
    summaryUpdatedAt: number | null;
    summaryUpdatedAtIso: string | null;
    summaryGeneration: string | null;
    attribution: {
        source: string;
        license: string;
        url: string;
    };
}

export interface ChartDataResponse {
    schema: number;
    kind: "chart";
    meta: DataMeta;
    query: {
        owner: string;
        repo: string;
        fullRepo: string;
        metrics: Metric[];
        range: ChartRange;
        start: number | null;
        startIso: string | null;
        end: number | null;
        endIso: string | null;
        lang: ApiLanguage;
    };
    package: {
        name: string;
        displayName: string;
        displayNames: LocalizedField;
        description: string | null;
        descriptions: LocalizedField;
        type: PackageType | null;
        repo: string;
        repoUrl: string;
        author: string | null;
        iconUrl: string | null;
        updatedAt: number | null;
        updatedAtIso: string | null;
    };
    current: {
        downloads: number | null;
        downloadDelta24h: number | null;
        rating: RatingDetail | null;
        ratingCountDelta24h: number | null;
        observedAt: number | null;
        observedAtIso: string | null;
    };
    summary: {
        totalPoints: number;
        observedPoints: number;
        hasBoundaryBaseline: boolean;
        firstPointAt: number | null;
        firstPointAtIso: string | null;
        lastPointAt: number | null;
        lastPointAtIso: string | null;
        firstObservedAt: number | null;
        firstObservedAtIso: string | null;
        lastObservedAt: number | null;
        lastObservedAtIso: string | null;
        spanDays: number;
        fullHistory: {
            pointCount: number;
            firstObservedAt: number | null;
            firstObservedAtIso: string | null;
            lastObservedAt: number | null;
            lastObservedAtIso: string | null;
        };
        downloads?: DownloadsRangeStats;
        rating?: MetricRangeStats;
        ratings?: MetricRangeStats;
    };
    sparklines: {
        downloads: number[] | null;
        ratingAverage: number[] | null;
    };
    series: ChartSeriesPoint[];
    links: {
        self: string;
        svg: string;
        png: string;
        developer: string;
    };
}

export interface CategoryBreakdownItem {
    type: PackageType;
    count: number;
    share: number;
    downloads: number;
    downloadShare: number;
    downloadDelta24h: number | null;
    ratedPackageCount: number;
    rating: RatingDetail | null;
    ratingCountDelta24h: number | null;
}

export interface DeveloperPackageDetail {
    rank: number;
    name: string;
    displayName: string;
    displayNames: LocalizedField;
    description: string | null;
    descriptions: LocalizedField;
    type: PackageType | null;
    repo: string;
    repoUrl: string;
    author: string | null;
    iconUrl: string | null;
    updatedAt: number | null;
    updatedAtIso: string | null;
    downloads: number;
    downloadShare: number;
    downloadDelta24h: number | null;
    rating: RatingDetail | null;
    ratingCountDelta24h: number | null;
    sparklines: {
        downloads: number[] | null;
        ratingAverage: number[] | null;
    };
    links: {
        data: string;
        svg: string;
        png: string;
    };
}

export interface DeveloperDataResponse {
    schema: number;
    kind: "developer";
    meta: DataMeta;
    query: {
        owner: string;
        types: PackageType[] | null;
        sort: DeveloperSort;
        limit: number | null;
        lang: ApiLanguage;
    };
    developer: {
        owner: string;
        author: string | null;
        authors: string[];
        profileUrl: string;
        avatarUrl: string;
    };
    summary: {
        packageCount: number;
        returnedPackageCount: number;
        totalPackageCount: number;
        ratedPackageCount: number;
        unratedPackageCount: number;
        totalDownloads: number;
        averageDownloadsPerPackage: number;
        downloadDelta24h: number | null;
        rating: RatingDetail | null;
        ratingCountDelta24h: number | null;
        latestPackageUpdatedAt: number | null;
        latestPackageUpdatedAtIso: string | null;
        topPackage: {
            name: string;
            displayName: string;
            repo: string;
            downloads: number;
        } | null;
    };
    categories: {
        counts: Record<PackageType, number>;
        allCounts: Record<PackageType, number>;
        breakdown: CategoryBreakdownItem[];
    };
    packages: DeveloperPackageDetail[];
    links: {
        self: string;
        svg: string;
        png: string;
    };
}

export interface ErrorDataResponse {
    schema: number;
    error: {
        code: string;
        status: number;
        message: string;
        hint: string;
        localized: {
            en: { message: string; hint: string; };
            zh: { message: string; hint: string; };
        };
        params?: Record<string, string | number>;
    };
}

export interface PluginSettings {
    apiBaseUrl: string;
    defaultView: ViewMode;
    lang: ApiLanguage;
    requestTimeoutMs: number;
    cacheTtlSec: number;
    enableDebugLog: boolean;

    chartRepo: string;
    chartMetrics: Metric[];
    chartRange: ChartRange;
    chartStart: string;
    chartEnd: string;
    chartHeight: number;
    chartShowTitle: boolean;
    chartShowLegend: boolean;
    chartShowGrid: boolean;
    chartShowArea: boolean;
    chartShowUpdated: boolean;
    chartShowDelta: boolean;
    chartShowDistribution: boolean;

    developerOwner: string;
    developerTypes: PackageType[];
    developerSort: DeveloperSort;
    developerLimit: number;
    developerLayout: DeveloperLayout;
    developerCustomName: string;
    developerShowIcons: boolean;
    developerHide: DeveloperHideKey[];
}

export type I18nDict = Record<string, string>;
