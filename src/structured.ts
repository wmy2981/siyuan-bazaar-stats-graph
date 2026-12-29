/**
 * Builds complete, self-describing JSON payloads for the structured data API:
 *   - GET /api/data/chart/{owner}/{repo}
 *   - GET /api/data/developer/{owner}
 *
 * All timestamps are emitted as Unix milliseconds alongside ISO-8601 UTC
 * strings, and expected errors map cleanly to semantic REST HTTP status codes
 * with bilingual messages and actionable hints.
 */
import type { ChartLanguage, Metric } from './chart'
import {
  ChartError,
  packageKey,
  type DeveloperData,
  type LocalizedMeta,
  type PackageData,
  type PackageType,
  type RatingDistribution,
  type RatingSnapshot,
  type RichDeveloperPackage,
} from './data'
import { localizeError, type ErrorCode, type ErrorValues, type LocalizedText } from './i18n'
import { packageTypes, sliceHistoryWithBaseline, type ChartDataOptions, type DeveloperDataOptions, type DeveloperSort } from './options'

/** Schema version of the JSON responses served by /api/data/*. */
export const DATA_API_SCHEMA = 1

const ATTRIBUTION = {
  source: 'TCOTC/siyuan-bazaar-stats',
  license: 'CC BY 4.0',
  url: 'https://github.com/TCOTC/siyuan-bazaar-stats',
} as const

export interface LocalizedField {
  en: string | null
  zh: string | null
}

export interface RatingDetail {
  average: number
  count: number
  distribution: RatingDistribution | null
}

export interface ChartSeriesPoint {
  timestamp: number
  iso: string
  synthetic: boolean
  downloads?: number
  rating?: number | null
  ratings?: number | null
  ratingDistribution?: RatingDistribution | null
}

export interface MetricRangeStats {
  start: number | null
  end: number | null
  delta: number | null
  deltaPercent: number | null
  min: number | null
  max: number | null
  pointCount: number
}

export interface DownloadsRangeStats extends MetricRangeStats {
  averagePerDay: number | null
}

export interface DataMeta {
  source: 'detail' | 'snapshots' | 'summary'
  stale: boolean
  upstreamSchema: number
  fetchedAt: string
  lastUpdated: number | null
  lastUpdatedIso: string | null
  summaryPublishedAt: number | null
  summaryPublishedAtIso: string | null
  summaryUpdatedAt: number | null
  summaryUpdatedAtIso: string | null
  summaryGeneration: string | null
  attribution: {
    source: string
    license: string
    url: string
  }
}

export interface ChartDataResponse {
  schema: typeof DATA_API_SCHEMA
  kind: 'chart'
  meta: DataMeta
  query: {
    owner: string
    repo: string
    fullRepo: string
    metrics: Metric[]
    range: '30d' | '90d' | '1y' | 'all' | 'custom'
    start: number | null
    startIso: string | null
    end: number | null
    endIso: string | null
    lang: ChartLanguage
  }
  package: {
    name: string
    displayName: string
    displayNames: LocalizedField
    description: string | null
    descriptions: LocalizedField
    type: PackageType | null
    repo: string
    repoUrl: string
    author: string | null
    iconUrl: string | null
    updatedAt: number | null
    updatedAtIso: string | null
  }
  current: {
    downloads: number | null
    downloadDelta24h: number | null
    rating: RatingDetail | null
    ratingCountDelta24h: number | null
    observedAt: number | null
    observedAtIso: string | null
  }
  summary: {
    totalPoints: number
    observedPoints: number
    hasBoundaryBaseline: boolean
    firstPointAt: number | null
    firstPointAtIso: string | null
    lastPointAt: number | null
    lastPointAtIso: string | null
    firstObservedAt: number | null
    firstObservedAtIso: string | null
    lastObservedAt: number | null
    lastObservedAtIso: string | null
    spanDays: number
    fullHistory: {
      pointCount: number
      firstObservedAt: number | null
      firstObservedAtIso: string | null
      lastObservedAt: number | null
      lastObservedAtIso: string | null
    }
    downloads?: DownloadsRangeStats
    rating?: MetricRangeStats
    ratings?: MetricRangeStats
  }
  sparklines: {
    downloads: number[] | null
    ratingAverage: number[] | null
  }
  series: ChartSeriesPoint[]
  links: {
    self: string
    svg: string
    png: string
    developer: string
  }
}

export interface CategoryBreakdownItem {
  type: PackageType
  count: number
  share: number
  downloads: number
  downloadShare: number
  downloadDelta24h: number | null
  ratedPackageCount: number
  rating: RatingDetail | null
  ratingCountDelta24h: number | null
}

export interface DeveloperPackageDetail {
  rank: number
  name: string
  displayName: string
  displayNames: LocalizedField
  description: string | null
  descriptions: LocalizedField
  type: PackageType | null
  repo: string
  repoUrl: string
  author: string | null
  iconUrl: string | null
  updatedAt: number | null
  updatedAtIso: string | null
  downloads: number
  downloadShare: number
  downloadDelta24h: number | null
  rating: RatingDetail | null
  ratingCountDelta24h: number | null
  sparklines: {
    downloads: number[] | null
    ratingAverage: number[] | null
  }
  links: {
    data: string
    svg: string
    png: string
  }
}

export interface DeveloperDataResponse {
  schema: typeof DATA_API_SCHEMA
  kind: 'developer'
  meta: DataMeta
  query: {
    owner: string
    types: PackageType[] | null
    sort: DeveloperSort
    limit: number | null
    lang: ChartLanguage
  }
  developer: {
    owner: string
    author: string | null
    authors: string[]
    profileUrl: string
    avatarUrl: string
  }
  summary: {
    packageCount: number
    returnedPackageCount: number
    totalPackageCount: number
    ratedPackageCount: number
    unratedPackageCount: number
    totalDownloads: number
    averageDownloadsPerPackage: number
    downloadDelta24h: number | null
    rating: RatingDetail | null
    ratingCountDelta24h: number | null
    latestPackageUpdatedAt: number | null
    latestPackageUpdatedAtIso: string | null
    topPackage: {
      name: string
      displayName: string
      repo: string
      downloads: number
    } | null
  }
  categories: {
    counts: Record<PackageType, number>
    allCounts: Record<PackageType, number>
    breakdown: CategoryBreakdownItem[]
  }
  packages: DeveloperPackageDetail[]
  links: {
    self: string
    svg: string
    png: string
  }
}

export interface ErrorDataResponse {
  schema: typeof DATA_API_SCHEMA
  error: {
    code: ErrorCode
    status: number
    message: string
    hint: string
    localized: {
      en: LocalizedText
      zh: LocalizedText
    }
    params?: ErrorValues
  }
}

/** Map an internal ChartError code to its semantic REST HTTP status code. */
export function errorHttpStatus(code: ErrorCode): number {
  switch (code) {
    case 'methodNotAllowed':
    case 'dataMethodNotAllowed':
      return 405
    case 'invalidChartUrl':
    case 'invalidDataUrl':
    case 'packageNotFound':
    case 'developerNotFound':
    case 'noPackagesInType':
    case 'noHistoryInRange':
      return 404
    case 'dataSourceUnavailable':
      return 503
    case 'dataSourceError':
    case 'dataSourceInvalid':
    case 'historyUnavailable':
    case 'historyTooLarge':
    case 'unsupportedSchema':
    case 'historyMalformed':
      return 502
    case 'renderFailed':
      return 500
    default:
      return 400
  }
}

/**
 * True when a failure is a transient upstream outage eligible for 24h stale
 * cache fallback. Contract mismatches (`unsupportedSchema`) and local failures
 * (`renderFailed`) are excluded so breaking changes surface immediately.
 */
export function isUpstreamError(code: ErrorCode): boolean {
  switch (code) {
    case 'dataSourceUnavailable':
    case 'dataSourceError':
    case 'dataSourceInvalid':
    case 'historyUnavailable':
    case 'historyTooLarge':
    case 'historyMalformed':
      return true
    default:
      return false
  }
}

/**
 * True when an error response should be short-cached (60s) in `caches.default`
 * to absorb burst traffic against missing resources or upstream outages.
 */
export function isCacheableError(code: ErrorCode): boolean {
  switch (code) {
    case 'packageNotFound':
    case 'developerNotFound':
    case 'noPackagesInType':
    case 'noHistoryInRange':
      return true
    default:
      return isUpstreamError(code)
  }
}

/** Build a structured REST JSON error payload with bilingual text and hints. */
export function buildErrorData(error: ChartError, lang: string | null): { status: number; body: ErrorDataResponse } {
  const status = errorHttpStatus(error.code)
  const en = localizeError(error.code, error.values, 'en')
  const zh = localizeError(error.code, error.values, 'zh')
  const primary = lang === 'zh' ? zh : en
  const hasParams = Object.keys(error.values).length > 0
  return {
    status,
    body: {
      schema: DATA_API_SCHEMA,
      error: {
        code: error.code,
        status,
        message: primary.message,
        hint: primary.hint,
        localized: { en, zh },
        ...(hasParams ? { params: error.values } : {}),
      },
    },
  }
}

function toIso(ms: number | undefined | null): string | null {
  return typeof ms === 'number' && Number.isFinite(ms) ? new Date(ms).toISOString() : null
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

function toRatingDetail(rating?: RatingSnapshot): RatingDetail | null {
  if (!rating) return null
  return {
    average: rating.average,
    count: rating.count,
    distribution: rating.distribution ? [...rating.distribution] : null,
  }
}

function computeMetricStats(values: number[]): MetricRangeStats {
  if (!values.length) {
    return { start: null, end: null, delta: null, deltaPercent: null, min: null, max: null, pointCount: 0 }
  }
  const start = values[0]!
  const end = values.at(-1)!
  const delta = roundTo(end - start, 6)
  const deltaPercent = start > 0 ? roundTo(((end - start) / start) * 100, 2) : null
  let min = start
  let max = start
  for (const v of values) {
    if (v < min) min = v
    if (v > max) max = v
  }
  return { start, end, delta, deltaPercent, min, max, pointCount: values.length }
}

function encodeRepoPath(repo: string): string {
  return repo
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/')
}

/** Build the complete JSON response for GET /api/data/chart/{owner}/{repo}. */
export function buildChartData(
  pkg: PackageData,
  options: ChartDataOptions,
  origin: string,
  requestUrl: string,
  fetchedAt: string,
  localized?: LocalizedMeta,
): ChartDataResponse {
  const startMs = options.start === undefined ? undefined : options.start * 1000
  const endMs = options.end === undefined ? undefined : options.end * 1000
  const { points, hasBoundaryBaseline } = sliceHistoryWithBaseline(pkg.history, startMs, endMs)
  if (!points.length) throw new ChartError('noHistoryInRange')

  const fullFirst = pkg.history[0]?.t ?? null
  const fullLast = pkg.history.reduce((latest, p) => (Number.isFinite(p.t) && p.t > latest ? p.t : latest), Number.NEGATIVE_INFINITY)
  const lastUpdated = Number.isFinite(fullLast) ? fullLast : null

  const observed = points.filter((p) => !p.synthetic)
  const firstPointAt = points[0]?.t ?? null
  const lastPointAt = points.at(-1)?.t ?? null
  const firstObservedAt = observed[0]?.t ?? null
  const lastObservedAt = observed.at(-1)?.t ?? null
  const spanDays = firstPointAt !== null && lastPointAt !== null ? roundTo((lastPointAt - firstPointAt) / 86_400_000, 4) : 0

  const selected = new Set<Metric>(options.metrics)
  const includeDownloads = selected.has('downloads')
  const includeRating = selected.has('rating')
  const includeRatings = selected.has('ratings')

  const series: ChartSeriesPoint[] = points.map((p) => {
    const item: ChartSeriesPoint = {
      timestamp: p.t,
      iso: new Date(p.t).toISOString(),
      synthetic: p.synthetic,
    }
    if (includeDownloads) item.downloads = p.d
    if (includeRating) item.rating = p.a ?? null
    if (includeRatings) item.ratings = p.c ?? null
    if (includeRating || includeRatings) item.ratingDistribution = p.x ? [...p.x] : null
    return item
  })

  let downloadsSummary: DownloadsRangeStats | undefined
  if (includeDownloads) {
    const base = computeMetricStats(points.map((p) => p.d))
    downloadsSummary = {
      ...base,
      averagePerDay: base.delta !== null && spanDays > 0 ? roundTo(base.delta / spanDays, 2) : null,
    }
  }
  const ratingSummary = includeRating ? computeMetricStats(points.map((p) => p.a).filter((v): v is number => v !== undefined)) : undefined
  const ratingsSummary = includeRatings ? computeMetricStats(points.map((p) => p.c).filter((v): v is number => v !== undefined)) : undefined

  const [canonicalOwner] = pkg.repo.split('/')
  const encodedRepo = encodeRepoPath(pkg.repo)
  const encodedOwner = encodeURIComponent(canonicalOwner || options.owner)

  return {
    schema: DATA_API_SCHEMA,
    kind: 'chart',
    meta: {
      source: pkg.source,
      stale: pkg.stale,
      upstreamSchema: pkg.upstreamSchema,
      fetchedAt,
      lastUpdated,
      lastUpdatedIso: toIso(lastUpdated),
      summaryPublishedAt: pkg.summaryMeta.publishedAt ?? null,
      summaryPublishedAtIso: toIso(pkg.summaryMeta.publishedAt),
      summaryUpdatedAt: pkg.summaryMeta.updatedAt ?? null,
      summaryUpdatedAtIso: toIso(pkg.summaryMeta.updatedAt),
      summaryGeneration: pkg.summaryMeta.generation ?? null,
      attribution: { ...ATTRIBUTION },
    },
    query: {
      owner: options.owner,
      repo: options.repo,
      fullRepo: options.fullRepo,
      metrics: [...options.metrics],
      range: options.range,
      start: startMs ?? null,
      startIso: toIso(startMs),
      end: endMs ?? null,
      endIso: toIso(endMs),
      lang: options.lang,
    },
    package: {
      name: pkg.name,
      displayName: pkg.displayName,
      displayNames: {
        en: localized?.displayNames.en ?? pkg.displayName,
        zh: localized?.displayNames.zh ?? pkg.displayName,
      },
      description: pkg.description ?? null,
      descriptions: {
        en: localized?.descriptions.en ?? null,
        zh: localized?.descriptions.zh ?? pkg.description ?? null,
      },
      type: pkg.type ?? null,
      repo: pkg.repo,
      repoUrl: `https://github.com/${pkg.repo}`,
      author: pkg.author ?? null,
      iconUrl: pkg.iconURL ?? null,
      updatedAt: pkg.updatedAt ?? null,
      updatedAtIso: toIso(pkg.updatedAt),
    },
    current: {
      downloads: pkg.current.downloads ?? null,
      downloadDelta24h: pkg.current.downloadDelta24h ?? null,
      rating: toRatingDetail(pkg.current.rating),
      ratingCountDelta24h: pkg.current.ratingCountDelta24h ?? null,
      observedAt: lastUpdated,
      observedAtIso: toIso(lastUpdated),
    },
    summary: {
      totalPoints: points.length,
      observedPoints: observed.length,
      hasBoundaryBaseline,
      firstPointAt,
      firstPointAtIso: toIso(firstPointAt),
      lastPointAt,
      lastPointAtIso: toIso(lastPointAt),
      firstObservedAt,
      firstObservedAtIso: toIso(firstObservedAt),
      lastObservedAt,
      lastObservedAtIso: toIso(lastObservedAt),
      spanDays,
      fullHistory: {
        pointCount: pkg.history.length,
        firstObservedAt: fullFirst,
        firstObservedAtIso: toIso(fullFirst),
        lastObservedAt: lastUpdated,
        lastObservedAtIso: toIso(lastUpdated),
      },
      ...(downloadsSummary ? { downloads: downloadsSummary } : {}),
      ...(ratingSummary ? { rating: ratingSummary } : {}),
      ...(ratingsSummary ? { ratings: ratingsSummary } : {}),
    },
    sparklines: {
      downloads: pkg.sparklineDownloads ? [...pkg.sparklineDownloads] : null,
      ratingAverage: pkg.sparklineAverage ? [...pkg.sparklineAverage] : null,
    },
    series,
    links: {
      self: requestUrl,
      svg: `${origin}/api/chart/${encodedRepo}`,
      png: `${origin}/api/png/chart/${encodedRepo}`,
      developer: `${origin}/api/data/developer/${encodedOwner}`,
    },
  }
}

/** Aggregate ratings across a group of packages, keeping the five-star histogram when every rated package carries one. */
function aggregateRatings(packages: readonly RichDeveloperPackage[]): { ratedCount: number; rating: RatingDetail | null } {
  let ratedCount = 0
  let sum = 0
  let count = 0
  let allHaveDistribution = true
  const dist: RatingDistribution = [0, 0, 0, 0, 0]
  for (const pkg of packages) {
    if (!pkg.rating || pkg.rating.count <= 0) continue
    ratedCount++
    sum += pkg.rating.average * pkg.rating.count
    count += pkg.rating.count
    if (pkg.rating.distribution) {
      for (let i = 0; i < 5; i++) dist[i] = dist[i]! + pkg.rating.distribution[i]!
    } else {
      allHaveDistribution = false
    }
  }
  if (!count) return { ratedCount: 0, rating: null }
  return {
    ratedCount,
    rating: {
      average: sum / count,
      count,
      distribution: allHaveDistribution ? dist : null,
    },
  }
}

function sortDeveloperPackages(packages: readonly RichDeveloperPackage[], sort: DeveloperSort): RichDeveloperPackage[] {
  const copy = [...packages]
  const byDownloads = (a: RichDeveloperPackage, b: RichDeveloperPackage) =>
    b.downloads - a.downloads || (b.rating?.count ?? 0) - (a.rating?.count ?? 0) || a.name.localeCompare(b.name)
  switch (sort) {
    case 'downloads':
      return copy.sort(byDownloads)
    case 'rating':
      return copy.sort((a, b) => (b.rating?.average ?? -1) - (a.rating?.average ?? -1) || (b.rating?.count ?? 0) - (a.rating?.count ?? 0) || byDownloads(a, b))
    case 'ratings':
      return copy.sort((a, b) => (b.rating?.count ?? 0) - (a.rating?.count ?? 0) || (b.rating?.average ?? -1) - (a.rating?.average ?? -1) || byDownloads(a, b))
    case 'delta24h':
      return copy.sort((a, b) => {
        const hasA = a.downloadDelta24h !== undefined
        const hasB = b.downloadDelta24h !== undefined
        if (hasA !== hasB) return hasA ? -1 : 1
        if (hasA && hasB) {
          const diff = b.downloadDelta24h! - a.downloadDelta24h!
          if (diff !== 0) return diff
        }
        return byDownloads(a, b)
      })
    case 'updated':
      return copy.sort((a, b) => (b.updatedAt ?? -1) - (a.updatedAt ?? -1) || byDownloads(a, b))
    case 'name':
      return copy.sort((a, b) => a.name.localeCompare(b.name))
  }
}

/** Build the complete JSON response for GET /api/data/developer/{owner}. */
export function buildDeveloperData(
  dev: DeveloperData,
  options: DeveloperDataOptions,
  origin: string,
  requestUrl: string,
  fetchedAt: string,
  localizedMap?: Map<string, LocalizedMeta>,
): DeveloperDataResponse {
  const matched = dev.packages
  const totalDownloads = matched.reduce((acc, pkg) => acc + pkg.downloads, 0)
  let dlDeltaSum = 0
  let hasDlDelta = false
  let ratingDeltaSum = 0
  let hasRatingDelta = false
  let latestPackageUpdatedAt: number | null = null

  const counts: Record<PackageType, number> = {
    plugins: 0,
    themes: 0,
    widgets: 0,
    icons: 0,
    templates: 0,
  }
  const byType = new Map<PackageType, RichDeveloperPackage[]>()

  for (const pkg of matched) {
    if (pkg.downloadDelta24h !== undefined) {
      dlDeltaSum += pkg.downloadDelta24h
      hasDlDelta = true
    }
    if (pkg.ratingCountDelta24h !== undefined) {
      ratingDeltaSum += pkg.ratingCountDelta24h
      hasRatingDelta = true
    }
    if (pkg.updatedAt !== undefined && (latestPackageUpdatedAt === null || pkg.updatedAt > latestPackageUpdatedAt)) {
      latestPackageUpdatedAt = pkg.updatedAt
    }
    if (pkg.type) {
      counts[pkg.type]++
      const list = byType.get(pkg.type) ?? []
      list.push(pkg)
      byType.set(pkg.type, list)
    }
  }

  const { ratedCount: ratedPackageCount, rating: aggregatedRating } = aggregateRatings(matched)

  const breakdown: CategoryBreakdownItem[] = []
  for (const type of packageTypes) {
    const group = byType.get(type)
    if (!group?.length) continue
    const groupDownloads = group.reduce((acc, pkg) => acc + pkg.downloads, 0)
    let groupDlDelta = 0
    let groupHasDlDelta = false
    let groupRatingDelta = 0
    let groupHasRatingDelta = false
    for (const pkg of group) {
      if (pkg.downloadDelta24h !== undefined) {
        groupDlDelta += pkg.downloadDelta24h
        groupHasDlDelta = true
      }
      if (pkg.ratingCountDelta24h !== undefined) {
        groupRatingDelta += pkg.ratingCountDelta24h
        groupHasRatingDelta = true
      }
    }
    const groupRating = aggregateRatings(group)
    breakdown.push({
      type,
      count: group.length,
      share: matched.length > 0 ? roundTo(group.length / matched.length, 4) : 0,
      downloads: groupDownloads,
      downloadShare: totalDownloads > 0 ? roundTo(groupDownloads / totalDownloads, 4) : 0,
      downloadDelta24h: groupHasDlDelta ? groupDlDelta : null,
      ratedPackageCount: groupRating.ratedCount,
      rating: groupRating.rating,
      ratingCountDelta24h: groupHasRatingDelta ? groupRatingDelta : null,
    })
  }

  const byDownloads = sortDeveloperPackages(matched, 'downloads')
  const top = byDownloads[0]
  const sorted = options.sort === 'downloads' ? byDownloads : sortDeveloperPackages(matched, options.sort)
  const returned = options.limit === undefined ? sorted : sorted.slice(0, options.limit)

  const packages: DeveloperPackageDetail[] = returned.map((pkg, index) => {
    const loc = localizedMap?.get(packageKey(pkg)) ?? localizedMap?.get(pkg.name)
    const encodedRepo = encodeRepoPath(pkg.repo)
    return {
      rank: index + 1,
      name: pkg.name,
      displayName: pkg.displayName,
      displayNames: {
        en: loc?.displayNames.en ?? pkg.displayName,
        zh: loc?.displayNames.zh ?? pkg.displayName,
      },
      description: pkg.description ?? null,
      descriptions: {
        en: loc?.descriptions.en ?? null,
        zh: loc?.descriptions.zh ?? pkg.description ?? null,
      },
      type: pkg.type ?? null,
      repo: pkg.repo,
      repoUrl: `https://github.com/${pkg.repo}`,
      author: pkg.author ?? null,
      iconUrl: pkg.iconURL ?? null,
      updatedAt: pkg.updatedAt ?? null,
      updatedAtIso: toIso(pkg.updatedAt),
      downloads: pkg.downloads,
      downloadShare: totalDownloads > 0 ? roundTo(pkg.downloads / totalDownloads, 4) : 0,
      downloadDelta24h: pkg.downloadDelta24h ?? null,
      rating: toRatingDetail(pkg.rating),
      ratingCountDelta24h: pkg.ratingCountDelta24h ?? null,
      sparklines: {
        downloads: pkg.sparklineDownloads ? [...pkg.sparklineDownloads] : null,
        ratingAverage: pkg.sparklineAverage ? [...pkg.sparklineAverage] : null,
      },
      links: {
        data: `${origin}/api/data/chart/${encodedRepo}`,
        svg: `${origin}/api/chart/${encodedRepo}`,
        png: `${origin}/api/png/chart/${encodedRepo}`,
      },
    }
  })

  const lastUpdated = dev.summaryMeta.publishedAt ?? dev.summaryMeta.updatedAt ?? null
  const encodedOwner = encodeURIComponent(dev.owner)

  return {
    schema: DATA_API_SCHEMA,
    kind: 'developer',
    meta: {
      source: 'summary',
      stale: false,
      upstreamSchema: dev.upstreamSchema,
      fetchedAt,
      lastUpdated,
      lastUpdatedIso: toIso(lastUpdated),
      summaryPublishedAt: dev.summaryMeta.publishedAt ?? null,
      summaryPublishedAtIso: toIso(dev.summaryMeta.publishedAt),
      summaryUpdatedAt: dev.summaryMeta.updatedAt ?? null,
      summaryUpdatedAtIso: toIso(dev.summaryMeta.updatedAt),
      summaryGeneration: dev.summaryMeta.generation ?? null,
      attribution: { ...ATTRIBUTION },
    },
    query: {
      owner: options.owner,
      types: options.types ? [...options.types] : null,
      sort: options.sort,
      limit: options.limit ?? null,
      lang: options.lang,
    },
    developer: {
      owner: dev.owner,
      author: dev.author ?? null,
      authors: [...dev.authors],
      profileUrl: `https://github.com/${encodedOwner}`,
      avatarUrl: `https://github.com/${encodeURIComponent(dev.owner.toLowerCase())}.png?size=128`,
    },
    summary: {
      packageCount: matched.length,
      returnedPackageCount: packages.length,
      totalPackageCount: dev.totalPackageCount,
      ratedPackageCount,
      unratedPackageCount: matched.length - ratedPackageCount,
      totalDownloads,
      averageDownloadsPerPackage: matched.length > 0 ? roundTo(totalDownloads / matched.length, 2) : 0,
      downloadDelta24h: hasDlDelta ? dlDeltaSum : null,
      rating: aggregatedRating,
      ratingCountDelta24h: hasRatingDelta ? ratingDeltaSum : null,
      latestPackageUpdatedAt,
      latestPackageUpdatedAtIso: toIso(latestPackageUpdatedAt),
      topPackage: top
        ? {
            name: top.name,
            displayName: top.displayName,
            repo: top.repo,
            downloads: top.downloads,
          }
        : null,
    },
    categories: {
      counts,
      allCounts: { ...dev.allTypeCounts },
      breakdown,
    },
    packages,
    links: {
      self: requestUrl,
      svg: `${origin}/api/developer/${encodedOwner}`,
      png: `${origin}/api/png/developer/${encodedOwner}`,
    },
  }
}
