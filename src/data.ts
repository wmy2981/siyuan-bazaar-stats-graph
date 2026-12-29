/**
 * Loads the observed history for one bazaar package.
 *
 * Resolution order: a GitHub repository is mapped to a bazaar package name via the
 * stats summary (GitHub Pages mirror first, primary host second), then the generated
 * per-package history is fetched. When that fails, the raw monthly snapshots are
 * replayed instead and the result is marked stale so the chart can advertise it.
 */
import type { ChartPoint } from './chart'
import { localizeError, type ErrorCode, type ErrorValues } from './i18n'

/** Official SiYuan bazaar catalog (Qiniu CDN); used only to resolve a name. */
const INDEX_URL = 'https://bazaar.b3logfile.com/bazaar/index.json'
/** Default SiYuan version sent to the official bazaar stage hash endpoint (overridable via SIYUAN_VERSION). */
const DEFAULT_SIYUAN_VERSION = '3.8.0'
const SIYUAN_VERSION_PATTERN = /^[0-9A-Za-z._-]{1,32}$/
/** Official SiYuan version endpoint returning the current bazaar stage hash. */
const bazaarVersionUrl = (version?: string): string => {
  const ver = version && SIYUAN_VERSION_PATTERN.test(version.trim()) ? version.trim() : DEFAULT_SIYUAN_VERSION
  return `https://siyuan-sync.b3logfile.com/apis/siyuan/version?ver=${encodeURIComponent(ver)}`
}
/** Official SiYuan bazaar stage catalog base URL (immutable per hash). */
const BAZAAR_STAGE_URL = 'https://oss.b3logfile.com/bazaar@'
/** Generated stats site: package name lookup and per-package history. */
const SUMMARY_URL = 'https://siyuan-bazaar-stats.mytemos.com/data/summary.json'
/** GitHub Pages mirror of the stats site, tried first for edge latency. */
const SUMMARY_MIRROR_URL = 'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json'
/** Per-package history on the generated stats site. */
const PACKAGE_URL = 'https://siyuan-bazaar-stats.mytemos.com/data/packages/'
/** GitHub Pages mirror of the per-package history. */
const PACKAGE_MIRROR_URL = 'https://github.mytemos.com/siyuan-bazaar-stats/data/packages/'
/** Raw monthly snapshots in TCOTC/siyuan-bazaar-stats; the last-resort source. */
const RAW_URL = 'https://raw.githubusercontent.com/TCOTC/siyuan-bazaar-stats/main/data/snapshots'
/** Cap on one monthly snapshot, enforced incrementally while streaming chunks. */
const MAX_SNAPSHOT_BYTES = 24 * 1024 * 1024
/** Cap on a single JSON artifact (summary, detail, catalog) to prevent unbounded buffering. */
const MAX_JSON_BYTES = 16 * 1024 * 1024
/** Maximum number of monthly snapshot files fetched concurrently during fallback replay. */
const SNAPSHOT_CONCURRENCY = 3
/** Maximum redirect hops followed when fetching allowlisted inline raster images. */
const MAX_REDIRECTS = 3
/** Cap on a fetched GitHub avatar so an oversized image never bloats an SVG card. */
const MAX_AVATAR_BYTES = 128 * 1024
/** Cap on a fetched bazaar package icon in SVG mode so oversized icons fall back cleanly. */
const MAX_ICON_BYTES = 160 * 1024
/** Stricter per-icon cap when rasterising developer cards to PNG via resvg. */
const MAX_PNG_ICON_BYTES = 64 * 1024
/** Total raw byte budget across all embedded package icons in SVG mode. */
const MAX_SVG_TOTAL_ICON_BYTES = 640 * 1024
/** Total raw byte budget across all embedded package icons in PNG mode. */
const MAX_PNG_TOTAL_ICON_BYTES = 256 * 1024
/** Edge cache lifetime for upstream summary.json (2 minutes). */
const SUMMARY_CACHE_CONTROL = 'public, max-age=120, s-maxage=120'
/** Edge cache lifetime for fetched GitHub avatars (24 hours). */
const AVATAR_CACHE_CONTROL = 'public, max-age=86400'
/** Edge cache lifetime for hash-pinned bazaar package icons (24 hours). */
const ICON_CACHE_CONTROL = 'public, max-age=86400'
/** Allowed hosts for upstream bazaar package icons (SSRF guard). */
const ICON_ALLOWED_HOSTS = new Set(['oss.b3logfile.com', 'bazaar.b3logfile.com'])
/** Edge cache lifetime for the current bazaar stage hash (5 minutes). */
const BAZAAR_VERSION_CACHE_CONTROL = 'public, max-age=300'
/** Edge cache lifetime for immutable hash-pinned bazaar stage catalogs (24 hours). */
const BAZAAR_STAGE_CACHE_CONTROL = 'public, max-age=86400'
/** Valid git commit hash format returned by the SiYuan version endpoint. */
const BAZAAR_HASH_PATTERN = /^[a-f0-9]{7,40}$/
/** CJK range used to detect Chinese-only fallback display names when catalog lookup is unavailable. */
const CJK_CHARS = /[\u3000-\u9fff\uf900-\ufaff\uff00-\uffef]/
/** Safe raster MIME types accepted for inline SVG data-URI avatars. */
const AVATAR_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])

/** Background task scheduler registered by the Worker entry point (defaults to fire-and-forget in tests). */
let cacheScheduler: (promise: Promise<unknown>) => void = (promise) => {
  void promise.catch(() => {})
}

/** Register the Worker's `waitUntil` handler so best-effort cache writes never block response latency. */
export function setCacheScheduler(scheduler: (promise: Promise<unknown>) => void): void {
  cacheScheduler = scheduler
}

/** Best-effort asynchronous `caches.default.put()` scheduled off the critical response path. */
export function scheduleCachePut(request: RequestInfo | URL, response: Response): void {
  if (typeof caches === 'undefined') return
  try {
    const task = Promise.resolve(caches.default.put(request, response)).catch(() => {})
    cacheScheduler(task)
  } catch {
    /* caching is best-effort */
  }
}
/**
 * Format version of the upstream `/data/` artifacts, which carry it as `schema`.
 * Upstream freezes the field names and entry URLs but bumps this number when the
 * shape changes (docs/data-contract.md), so a different value must be refused
 * rather than read as if the fields still meant the same thing.
 */
const DATA_SCHEMA = 1

/**
 * Upstream record shapes. The collector abbreviates every metric key to keep the
 * snapshots small: d = downloads, a = average rating, c = rating count and
 * x = the five-star histogram (index 0 is one star).
 */
interface Stats {
  d?: number
  a?: number
  c?: number
  x?: number[]
}
interface Snapshot {
  t: number
  full?: boolean
  p: Record<string, Stats>
}
/** Bazaar package categories frozen by upstream summary.json. */
export type PackageType = 'plugins' | 'themes' | 'widgets' | 'icons' | 'templates'

const PACKAGE_TYPES: ReadonlySet<string> = new Set<PackageType>(['plugins', 'themes', 'widgets', 'icons', 'templates'])

interface SummaryRating {
  average?: number
  count?: number
  distribution?: number[]
}

interface SummaryPackage {
  name: string
  type?: string
  repo?: string
  author?: string
  displayName?: string
  description?: string
  iconURL?: string
  downloads?: number
  rating?: SummaryRating
  downloadDelta24h?: number
  ratingCountDelta24h?: number
  sparklineDownloads?: number[]
  sparklineAverage?: number[]
  updatedAt?: number
}

interface Summary {
  schema?: number
  updatedAt?: number
  publishedAt?: number
  generation?: string
  packages?: SummaryPackage[]
}
interface PackageDetail {
  schema?: number
  name: string
  type?: string
  repo: string
  author?: string
  displayName?: string
  description?: string
  iconURL?: string
  updatedAt?: number
  current: Stats
  /** Detail rows also carry the histogram, which rating() prefers over a and c. */
  history: (Stats & { t: number })[]
}

/** Five-star rating histogram: index 0 = 1 star ... index 4 = 5 stars. */
export type RatingDistribution = [number, number, number, number, number]

/** Normalised rating aggregate, preserving the five-star histogram when present. */
export interface RatingSnapshot {
  average: number
  count: number
  distribution?: RatingDistribution
}

/** Rich observation point used by the structured data API, preserving `x`. */
export interface RichHistoryPoint {
  t: number
  d: number
  a?: number
  c?: number
  x?: RatingDistribution
}

/** Upstream summary timing and generation metadata (timestamps in Unix ms). */
export interface SummaryMeta {
  publishedAt?: number
  updatedAt?: number
  generation?: string
}

/** Bilingual metadata resolved from the official SiYuan bazaar stage catalog. */
export interface LocalizedMeta {
  displayNames: { en?: string; zh?: string }
  descriptions: { en?: string; zh?: string }
}

/** Complete package metadata and history handed to the structured data builder. */
export interface PackageData {
  name: string
  displayName: string
  description?: string
  type?: PackageType
  repo: string
  author?: string
  iconURL?: string
  updatedAt?: number
  current: {
    downloads?: number
    rating?: RatingSnapshot
    downloadDelta24h?: number
    ratingCountDelta24h?: number
  }
  sparklineDownloads?: number[]
  sparklineAverage?: number[]
  history: RichHistoryPoint[]
  source: 'detail' | 'snapshots'
  stale: boolean
  upstreamSchema: number
  summaryMeta: SummaryMeta
}

/** Rich per-package summary record handed to the developer structured data builder. */
export interface RichDeveloperPackage {
  name: string
  displayName: string
  description?: string
  iconURL?: string
  type?: PackageType
  repo: string
  author?: string
  updatedAt?: number
  downloads: number
  downloadDelta24h?: number
  rating?: RatingSnapshot
  ratingCountDelta24h?: number
  sparklineDownloads?: number[]
  sparklineAverage?: number[]
}

/** Complete developer dataset handed to the structured data builder. */
export interface DeveloperData {
  owner: string
  author?: string
  authors: string[]
  totalPackageCount: number
  allTypeCounts: Record<PackageType, number>
  packages: RichDeveloperPackage[]
  upstreamSchema: number
  summaryMeta: SummaryMeta
}

/**
 * Error carrying a localisable code and its substitutions.
 *
 * The HTTP status is not part of it: both chart routes answer 200 with an error
 * image on purpose, so nothing downstream may switch on a status.
 */
export class ChartError extends Error {
  readonly hint: string
  constructor(
    readonly code: ErrorCode,
    readonly values: ErrorValues = {},
  ) {
    const text = localizeError(code, values, 'en')
    super(text.message)
    this.hint = text.hint
  }
}

/** Normalised history handed to the renderer. */
export interface PackageHistory {
  name: string
  displayName: string
  history: ChartPoint[]
  stale?: boolean
}

/** One bazaar package belonging to a developer, normalised from summary.json. */
export interface DeveloperPackage {
  name: string
  displayName: string
  /** Optional per-language display names resolved from the official bazaar stage catalog. */
  displayNames?: { en?: string; zh?: string }
  /** Upstream package icon URL from summary.json (used to fetch an inline data URI). */
  iconURL?: string
  /** Inline base64 data URI for the package icon, when available. */
  icon?: string
  type?: PackageType
  repo: string
  downloads: number
  downloadDelta24h?: number
  ratingAverage?: number
  ratingCount: number
  ratingCountDelta24h?: number
}

/** Aggregated developer statistics handed to the developer card renderer. */
export interface DeveloperProfile {
  owner: string
  author?: string
  packageCount: number
  ratedPackageCount: number
  totalDownloads: number
  downloadDelta24h?: number
  ratingAverage?: number
  ratingCount: number
  ratingCountDelta24h?: number
  typeCounts: Partial<Record<PackageType, number>>
  packages: DeveloperPackage[]
  /** Upstream summary publish/update time in Unix milliseconds. */
  lastUpdated?: number
  /** Inline base64 data URI for the developer's GitHub avatar, when available. */
  avatar?: string
}

/**
 * Fetch with a 15s timeout. A slow answer is treated as an outage instead of being
 * retried inside the same request: the caller already has a stale-cache fallback.
 */
async function get(url: string, timeout = 15_000): Promise<Response> {
  try {
    return await fetch(url, {
      signal: AbortSignal.timeout(timeout),
      cf: { cacheEverything: false, cacheTtl: 0 },
      headers: { 'User-Agent': 'siyuan-bazaar-stats-graph/1.0', Accept: 'application/json, application/x-ndjson, text/plain' },
    })
  } catch {
    throw new ChartError('dataSourceUnavailable')
  }
}

/**
 * Read a response body incrementally while enforcing a hard byte cap.
 *
 * Checks `content-length` up front and cancels the underlying stream as soon as
 * accumulated bytes exceed `maxBytes`, preventing chunked or oversized bodies
 * from exhausting Worker isolate memory.
 */
export async function readBytesWithLimit(response: Response, maxBytes: number): Promise<Uint8Array | undefined> {
  const lengthHeader = response.headers.get('content-length')
  if (lengthHeader !== null) {
    const declared = Number(lengthHeader)
    if (Number.isFinite(declared) && declared > maxBytes) {
      await response.body?.cancel().catch(() => {})
      return undefined
    }
  }
  if (!response.body) {
    try {
      const bytes = new Uint8Array(await response.arrayBuffer())
      return bytes.byteLength <= maxBytes ? bytes : undefined
    } catch {
      return undefined
    }
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value?.byteLength) continue
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => {})
        return undefined
      }
      chunks.push(value)
    }
  } catch {
    await reader.cancel().catch(() => {})
    return undefined
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}

/** Fetch and parse JSON, mapping transport, status and parse failures to their own codes. */
async function json<T>(url: string): Promise<T> {
  const response = await get(url)
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw new ChartError('dataSourceError', { status: response.status })
  }
  const bytes = await readBytesWithLimit(response, MAX_JSON_BYTES)
  if (!bytes) throw new ChartError('dataSourceInvalid')
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as T
  } catch {
    throw new ChartError('dataSourceInvalid')
  }
}

/**
 * Refuse artifacts written for another schema.
 *
 * A missing value is accepted: the GitHub Pages mirror can lag behind the primary
 * host, and artifacts published before the field existed are still schema 1.
 */
function assertSchema(value: { schema?: unknown }): void {
  const schema = value.schema === undefined ? DATA_SCHEMA : value.schema
  if (schema !== DATA_SCHEMA) throw new ChartError('unsupportedSchema', { schema: String(schema), supported: String(DATA_SCHEMA) })
}

/** Extract GitHub owner and repo preserving original casing. */
const repoParts = (repo: unknown): [string, string] | undefined => {
  if (typeof repo !== 'string') return undefined
  try {
    const url = new URL(repo.startsWith('http') ? repo : `https://github.com/${repo}`)
    if (url.hostname !== 'github.com' && url.hostname !== 'www.github.com') return undefined
    const parts = url.pathname
      .replace(/\.git$/, '')
      .split('/')
      .filter(Boolean)
    return parts.length >= 2 ? [parts[0]!, parts[1]!] : undefined
  } catch {
    return undefined
  }
}

/** Normalise a GitHub URL or slug into a lowercase owner/repo pair. */
const repoNames = (repo: unknown): string[] => {
  const parts = repoParts(repo)
  return parts ? [`${parts[0]}/${parts[1]}`.toLowerCase()] : []
}

/** Fetch summary.json (short-TTL edge cache, then GitHub Pages mirror, then primary host) and validate schema. */
async function loadSummary(): Promise<Summary> {
  const cacheKey = new Request(SUMMARY_URL, { method: 'GET' })
  if (typeof caches !== 'undefined') {
    try {
      const hit = await caches.default.match(cacheKey)
      if (hit) {
        const bytes = await readBytesWithLimit(hit, MAX_JSON_BYTES)
        if (bytes) {
          const cached = JSON.parse(new TextDecoder().decode(bytes)) as Summary
          assertSchema(cached)
          return cached
        }
      }
    } catch (cause) {
      if (cause instanceof ChartError) throw cause
      /* fall through to network */
    }
  }
  let summary: Summary
  try {
    summary = await json(SUMMARY_MIRROR_URL)
  } catch {
    summary = await json(SUMMARY_URL)
  }
  assertSchema(summary)
  scheduleCachePut(
    cacheKey,
    new Response(JSON.stringify(summary), {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': SUMMARY_CACHE_CONTROL },
    }),
  )
  return summary
}

/**
 * Map owner/repo to a bazaar package name and its optional summary record.
 *
 * The summary mirror lists repository URLs, so it is the cheapest lookup; the
 * official catalog is only consulted when the mirror has no entry (typically for
 * packages published after the last stats collection). A miss in both is a
 * user-facing "package not found".
 */
async function resolvePackageEntry(repo: string): Promise<{ name: string; summary: Summary; summaryPkg?: SummaryPackage }> {
  const wanted = repo.toLowerCase()
  const summary = await loadSummary()
  const summaryPkg = summary.packages?.find((item) => repoNames(item.repo).includes(wanted))
  let name = summaryPkg?.name
  if (!name) {
    try {
      const index = await json<Record<string, unknown>>(INDEX_URL)
      name = findInIndex(index, wanted)
    } catch {
      // Preserve the actionable not-found response if the secondary index is unavailable.
    }
  }
  if (!name) throw new ChartError('packageNotFound', { repo })
  return { name, summary, summaryPkg }
}

/** Resolve one summary rating entry into exact weighted sum, count and optional histogram. */
function summaryRating(entry?: SummaryRating): { sum: number; count: number; average: number; distribution?: RatingDistribution } | undefined {
  if (!entry || typeof entry !== 'object') return undefined
  const dist = extractDistribution(entry.distribution)
  if (dist) {
    const count = dist.reduce((a, b) => a + b, 0)
    if (count > 0) {
      const sum = dist.reduce((acc, n, i) => acc + n * (i + 1), 0)
      return { sum, count, average: sum / count, distribution: dist }
    }
    return undefined
  }
  if (Number.isFinite(entry.average) && Number.isFinite(entry.count) && entry.count! > 0 && entry.average! >= 1 && entry.average! <= 5) {
    return { sum: entry.average! * entry.count!, count: entry.count!, average: entry.average! }
  }
  return undefined
}

/** Validate a five-star rating distribution array. */
function extractDistribution(raw: unknown): RatingDistribution | undefined {
  if (!Array.isArray(raw) || raw.length !== 5) return undefined
  if (!raw.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)) return undefined
  return [raw[0]!, raw[1]!, raw[2]!, raw[3]!, raw[4]!]
}

/** Validate a sparkline array of finite numbers. */
function extractNumberArray(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw) || !raw.length) return undefined
  if (!raw.every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined
  return [...raw]
}

/** Normalise an optional package type string against the frozen category set. */
function normalizePackageType(raw: unknown): PackageType | undefined {
  return typeof raw === 'string' && PACKAGE_TYPES.has(raw) ? (raw as PackageType) : undefined
}

/** Trim a non-empty string field, returning undefined when absent or blank. */
function nonEmptyString(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined
}

/** Convert a positive upstream Unix-second timestamp to Unix milliseconds. */
function unixSecondsToMs(raw: unknown): number | undefined {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw * 1000 : undefined
}

/** Extract summary-level publication metadata with timestamps converted to Unix ms. */
function extractSummaryMeta(summary: Summary): SummaryMeta {
  return {
    publishedAt: unixSecondsToMs(summary.publishedAt),
    updatedAt: unixSecondsToMs(summary.updatedAt),
    generation: nonEmptyString(summary.generation),
  }
}

/** Shared owner + optional package-type lookup over summary.json. */
async function resolveDeveloperEntries(
  owner: string,
  types?: PackageType[],
): Promise<{
  summary: Summary
  canonicalOwner: string
  owned: { item: SummaryPackage; owner: string; repo: string }[]
  matched: { item: SummaryPackage; owner: string; repo: string }[]
}> {
  const wanted = owner.toLowerCase()
  const summary = await loadSummary()
  const owned: { item: SummaryPackage; owner: string; repo: string }[] = []
  for (const item of summary.packages ?? []) {
    const parts = repoParts(item.repo)
    if (parts && parts[0].toLowerCase() === wanted) {
      owned.push({ item, owner: parts[0], repo: `${parts[0]}/${parts[1]}` })
    }
  }
  if (!owned.length) throw new ChartError('developerNotFound', { owner })
  const canonicalOwner = owned[0]!.owner
  const typeSet = types?.length ? new Set<PackageType>(types) : undefined
  const matched = typeSet
    ? owned.filter(({ item }) => {
        const pkgType = normalizePackageType(item.type)
        return pkgType !== undefined && typeSet.has(pkgType)
      })
    : owned
  if (!matched.length) throw new ChartError('noPackagesInType', { owner: canonicalOwner })
  return { summary, canonicalOwner, owned, matched }
}

/**
 * Load all detailed package metadata owned by a GitHub account for the
 * structured developer data API.
 */
export async function loadDeveloperData(owner: string, types?: PackageType[]): Promise<DeveloperData> {
  const { summary, canonicalOwner, owned, matched } = await resolveDeveloperEntries(owner, types)

  const allTypeCounts: Record<PackageType, number> = {
    plugins: 0,
    themes: 0,
    widgets: 0,
    icons: 0,
    templates: 0,
  }
  for (const { item } of owned) {
    const pkgType = normalizePackageType(item.type)
    if (pkgType) allTypeCounts[pkgType]++
  }

  const authorCounts = new Map<string, number>()
  const packages: RichDeveloperPackage[] = []

  for (const { item, repo } of matched) {
    const downloads = Number.isFinite(item.downloads) && item.downloads! >= 0 ? item.downloads! : 0
    const dlDelta = Number.isFinite(item.downloadDelta24h) ? item.downloadDelta24h : undefined
    const rDelta = Number.isFinite(item.ratingCountDelta24h) ? item.ratingCountDelta24h : undefined
    const rated = summaryRating(item.rating)
    const pkgType = normalizePackageType(item.type)
    const author = nonEmptyString(item.author)
    if (author) authorCounts.set(author, (authorCounts.get(author) ?? 0) + 1)

    packages.push({
      name: item.name,
      displayName: nonEmptyString(item.displayName) || item.name,
      description: nonEmptyString(item.description),
      iconURL: nonEmptyString(item.iconURL),
      type: pkgType,
      repo,
      author,
      updatedAt: unixSecondsToMs(item.updatedAt),
      downloads,
      downloadDelta24h: dlDelta,
      rating: rated ? { average: rated.average, count: rated.count, ...(rated.distribution ? { distribution: rated.distribution } : {}) } : undefined,
      ratingCountDelta24h: rDelta,
      sparklineDownloads: extractNumberArray(item.sparklineDownloads),
      sparklineAverage: extractNumberArray(item.sparklineAverage),
    })
  }

  const authors = [...authorCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name)
  return {
    owner: canonicalOwner,
    author: authors[0],
    authors,
    totalPackageCount: owned.length,
    allTypeCounts,
    packages,
    upstreamSchema: DATA_SCHEMA,
    summaryMeta: extractSummaryMeta(summary),
  }
}

/**
 * Load and aggregate all bazaar packages owned by a GitHub account.
 *
 * Matches `summary.json` entries by the repository owner (case-insensitive) and
 * optionally narrows the aggregation to the requested package types.
 */
export async function loadDeveloper(owner: string, types?: PackageType[]): Promise<DeveloperProfile> {
  const { summary, canonicalOwner, matched } = await resolveDeveloperEntries(owner, types)

  let totalDownloads = 0
  let downloadDelta24h = 0
  let hasDownloadDelta = false
  let ratingSum = 0
  let ratingCount = 0
  let ratedPackageCount = 0
  let ratingCountDelta24h = 0
  let hasRatingDelta = false
  const typeCounts: Partial<Record<PackageType, number>> = {}
  const authorCounts = new Map<string, number>()
  const packages: DeveloperPackage[] = []

  for (const { item, repo } of matched) {
    const downloads = Number.isFinite(item.downloads) && item.downloads! >= 0 ? item.downloads! : 0
    totalDownloads += downloads
    const dlDelta = Number.isFinite(item.downloadDelta24h) ? item.downloadDelta24h : undefined
    if (dlDelta !== undefined) {
      downloadDelta24h += dlDelta
      hasDownloadDelta = true
    }
    const rDelta = Number.isFinite(item.ratingCountDelta24h) ? item.ratingCountDelta24h : undefined
    if (rDelta !== undefined) {
      ratingCountDelta24h += rDelta
      hasRatingDelta = true
    }
    const rated = summaryRating(item.rating)
    if (rated) {
      ratingSum += rated.sum
      ratingCount += rated.count
      ratedPackageCount++
    }
    const pkgType = typeof item.type === 'string' && PACKAGE_TYPES.has(item.type) ? (item.type as PackageType) : undefined
    if (pkgType) typeCounts[pkgType] = (typeCounts[pkgType] ?? 0) + 1
    const author = typeof item.author === 'string' ? item.author.trim() : ''
    if (author) authorCounts.set(author, (authorCounts.get(author) ?? 0) + 1)

    packages.push({
      name: item.name,
      displayName: (typeof item.displayName === 'string' && item.displayName.trim()) || item.name,
      iconURL: typeof item.iconURL === 'string' && item.iconURL.trim() ? item.iconURL.trim() : undefined,
      type: pkgType,
      repo,
      downloads,
      downloadDelta24h: dlDelta,
      ratingAverage: rated?.average,
      ratingCount: rated?.count ?? 0,
      ratingCountDelta24h: rDelta,
    })
  }

  packages.sort((a, b) => b.downloads - a.downloads || b.ratingCount - a.ratingCount || a.name.localeCompare(b.name))
  const topAuthor = [...authorCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  const rawTimestamp =
    Number.isFinite(summary.publishedAt) && summary.publishedAt! > 0
      ? summary.publishedAt!
      : Number.isFinite(summary.updatedAt) && summary.updatedAt! > 0
        ? summary.updatedAt!
        : undefined

  return {
    owner: canonicalOwner,
    author: topAuthor,
    packageCount: packages.length,
    ratedPackageCount,
    totalDownloads,
    downloadDelta24h: hasDownloadDelta ? downloadDelta24h : undefined,
    ratingAverage: ratingCount > 0 ? ratingSum / ratingCount : undefined,
    ratingCount,
    ratingCountDelta24h: hasRatingDelta ? ratingCountDelta24h : undefined,
    typeCounts,
    packages,
    lastUpdated: rawTimestamp === undefined ? undefined : rawTimestamp * 1000,
  }
}

/** Encode raw bytes as base64 using standard Web APIs (Worker and Node compatible). */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

/** Extract an allowed raster image MIME type from a Content-Type header. */
function avatarMimeType(header: string | null): string | undefined {
  const mime = header?.split(';', 1)[0]?.trim().toLowerCase()
  return mime && AVATAR_MIME_TYPES.has(mime) ? mime : undefined
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

/** Validate that a GitHub avatar URL (or redirect hop) stays on HTTPS GitHub avatar hosts. */
function isAllowedAvatarUrl(raw: string | undefined): raw is string {
  if (!raw) return false
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'https:') return false
    return (
      parsed.hostname === 'github.com' || parsed.hostname === 'avatars.githubusercontent.com' || /^avatars\d+\.githubusercontent\.com$/.test(parsed.hostname)
    )
  } catch {
    return false
  }
}

/** Validate that a package icon URL uses HTTPS on an allowed SiYuan bazaar host. */
function isAllowedIconUrl(raw: string | undefined): raw is string {
  if (!raw) return false
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'https:' && ICON_ALLOWED_HOSTS.has(parsed.hostname)
  } catch {
    return false
  }
}

/**
 * Fetch an image URL with `redirect: 'manual'` and validate every redirect hop
 * against `isAllowed` so an open redirect on an allowlisted host cannot bypass
 * SSRF host restrictions.
 */
async function fetchWithAllowedRedirects(
  initialUrl: string,
  isAllowed: (url: string | undefined) => url is string,
  headers: Record<string, string>,
  timeout: number,
): Promise<Response | undefined> {
  let currentUrl = initialUrl
  const signal = AbortSignal.timeout(timeout)
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isAllowed(currentUrl)) return undefined
    let response: Response
    try {
      response = await fetch(currentUrl, { signal, headers, redirect: 'manual' })
    } catch {
      return undefined
    }
    if (!REDIRECT_STATUSES.has(response.status)) return response
    const location = response.headers.get('location')
    await response.body?.cancel().catch(() => {})
    if (!location) return undefined
    let nextUrl: string
    try {
      nextUrl = new URL(location, currentUrl).toString()
    } catch {
      return undefined
    }
    if (!isAllowed(nextUrl)) return undefined
    currentUrl = nextUrl
  }
  return undefined
}

interface InlineRasterResult {
  dataUri: string
  byteLength: number
}

/** Best-effort cached raster fetch encoded as an inline base64 data URI. */
async function loadInlineRaster(
  url: string,
  maxBytes: number,
  cacheControl: string,
  timeout: number,
  isAllowed: (candidate: string | undefined) => candidate is string,
): Promise<InlineRasterResult | undefined> {
  if (!isAllowed(url)) return undefined
  if (typeof caches !== 'undefined') {
    try {
      const hit = await caches.default.match(url)
      if (hit) {
        const mime = avatarMimeType(hit.headers.get('content-type'))
        const bytes = await readBytesWithLimit(hit, maxBytes)
        if (mime && bytes && bytes.length > 0) {
          return { dataUri: `data:${mime};base64,${bytesToBase64(bytes)}`, byteLength: bytes.byteLength }
        }
      }
    } catch {
      /* fall through to network */
    }
  }
  const response = await fetchWithAllowedRedirects(
    url,
    isAllowed,
    { 'User-Agent': 'siyuan-bazaar-stats-graph/1.0', Accept: 'image/png, image/jpeg, image/webp, image/*' },
    timeout,
  )
  if (!response) return undefined
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    return undefined
  }
  const mime = avatarMimeType(response.headers.get('content-type'))
  if (!mime) {
    await response.body?.cancel().catch(() => {})
    return undefined
  }
  const bytes = await readBytesWithLimit(response, maxBytes)
  if (!bytes || !bytes.length) return undefined
  scheduleCachePut(
    url,
    new Response(bytes.slice(), {
      headers: { 'Content-Type': mime, 'Cache-Control': cacheControl },
    }),
  )
  return { dataUri: `data:${mime};base64,${bytesToBase64(bytes)}`, byteLength: bytes.byteLength }
}

/**
 * Fetch a GitHub user's avatar and encode it as a self-contained data URI.
 *
 * Cached best-effort in the edge Cache API for 24 hours. Any network, timeout,
 * size or MIME error resolves to undefined so the developer card gracefully
 * falls back to its built-in vector icon.
 */
export async function loadAvatar(owner: string): Promise<string | undefined> {
  const url = `https://github.com/${encodeURIComponent(owner.toLowerCase())}.png?size=64`
  const result = await loadInlineRaster(url, MAX_AVATAR_BYTES, AVATAR_CACHE_CONTROL, 5_000, isAllowedAvatarUrl)
  return result?.dataUri
}

/** Composite key scoping a package name by its bazaar category to avoid cross-type collisions. */
export function packageKey(pkg: { name: string; type?: PackageType }): string {
  return pkg.type ? `${pkg.type}:${pkg.name}` : pkg.name
}

export interface PackageIconBudget {
  /** Use stricter per-icon and total payload caps suited for resvg PNG rasterisation. */
  png?: boolean
  maxBytesPerIcon?: number
  maxTotalBytes?: number
}

/**
 * Fetch and base64-encode icons for a list of bazaar packages in parallel.
 *
 * Each icon uses a short timeout (3s) and strict host/MIME/size checks. A total
 * inline payload budget is enforced in package priority order (stricter for PNG
 * rasterisation), and any omitted icon falls back cleanly to the category dot.
 */
export async function loadPackageIcons(packages: readonly DeveloperPackage[], budget: PackageIconBudget = {}): Promise<Map<string, string>> {
  const icons = new Map<string, string>()
  if (!packages.length) return icons
  const maxBytesPerIcon = budget.maxBytesPerIcon ?? (budget.png ? MAX_PNG_ICON_BYTES : MAX_ICON_BYTES)
  const maxTotalBytes = budget.maxTotalBytes ?? (budget.png ? MAX_PNG_TOTAL_ICON_BYTES : MAX_SVG_TOTAL_ICON_BYTES)
  const fetched = await Promise.all(
    packages.map(async (pkg) => {
      if (!isAllowedIconUrl(pkg.iconURL)) return undefined
      return loadInlineRaster(pkg.iconURL, maxBytesPerIcon, ICON_CACHE_CONTROL, 3_000, isAllowedIconUrl)
    }),
  )
  let totalBytes = 0
  for (let i = 0; i < packages.length; i++) {
    const item = fetched[i]
    if (!item) continue
    if (totalBytes + item.byteLength > maxTotalBytes) continue
    totalBytes += item.byteLength
    icons.set(packageKey(packages[i]!), item.dataUri)
  }
  return icons
}

/** Unescape common HTML entities found in SiYuan bazaar manifest strings. */
function unescapeHtmlEntities(value: string): string {
  return value
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&#39;', "'")
    .replace(/&#(\d+);/g, (raw, code: string) => {
      const cp = Number(code)
      return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : raw
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (raw, hex: string) => {
      const cp = parseInt(hex, 16)
      return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : raw
    })
    .replaceAll('&amp;', '&')
}

/** Pick the first non-empty trimmed locale value from a bazaar displayName map. */
function pickLocale(map: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const raw = map[key]
    if (typeof raw === 'string' && raw.trim()) return unescapeHtmlEntities(raw.trim())
  }
  return undefined
}

/** Best-effort cached JSON fetch for optional enrichment sources. */
async function cachedJson<T>(url: string, cacheControl: string, timeout = 5_000): Promise<T | undefined> {
  if (typeof caches !== 'undefined') {
    try {
      const hit = await caches.default.match(url)
      if (hit) {
        const bytes = await readBytesWithLimit(hit, MAX_JSON_BYTES)
        if (bytes) return JSON.parse(new TextDecoder().decode(bytes)) as T
      }
    } catch {
      /* fall through to network */
    }
  }
  let response: Response
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(timeout),
      headers: { 'User-Agent': 'siyuan-bazaar-stats-graph/1.0', Accept: 'application/json' },
    })
  } catch {
    return undefined
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    return undefined
  }
  const bytes = await readBytesWithLimit(response, MAX_JSON_BYTES)
  if (!bytes) return undefined
  try {
    const text = new TextDecoder().decode(bytes)
    const parsed = JSON.parse(text) as T
    scheduleCachePut(url, new Response(text, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cacheControl } }))
    return parsed
  } catch {
    return undefined
  }
}

interface BazaarStageFile {
  repos?: {
    package?: {
      name?: string
      displayName?: string | Record<string, unknown>
      description?: string | Record<string, unknown>
    }
  }[]
}

/** Extract English and Chinese values from a string or locale map in a bazaar manifest. */
function extractLocalizedText(raw: unknown): { en?: string; zh?: string } | undefined {
  if (typeof raw === 'string' && raw.trim()) {
    const clean = unescapeHtmlEntities(raw.trim())
    return { en: clean, zh: clean }
  }
  if (raw && typeof raw === 'object') {
    const map = raw as Record<string, unknown>
    const en = pickLocale(map, ['en_US', 'en-US', 'en', 'default'])
    const zh = pickLocale(map, ['zh_CN', 'zh-CN', 'zh_Hans', 'zh-Hans', 'zh', 'default'])
    if (en || zh) return { en, zh }
  }
  return undefined
}

/**
 * Resolve English and Chinese display names and descriptions for a set of
 * bazaar packages from the official SiYuan bazaar stage catalogs.
 */
export async function loadLocalizedMeta(
  packages: readonly { name: string; displayName: string; description?: string; type?: PackageType }[],
  siyuanVersion?: string,
): Promise<Map<string, LocalizedMeta>> {
  const result = new Map<string, LocalizedMeta>()
  if (!packages.length) return result
  const wantedKeys = new Set(packages.map((pkg) => packageKey(pkg)))
  const typesToFetch = [...new Set(packages.map((pkg) => pkg.type).filter((type): type is PackageType => Boolean(type)))]

  if (typesToFetch.length) {
    const version = await cachedJson<{ bazaar?: unknown }>(bazaarVersionUrl(siyuanVersion), BAZAAR_VERSION_CACHE_CONTROL)
    const hash = typeof version?.bazaar === 'string' && BAZAAR_HASH_PATTERN.test(version.bazaar) ? version.bazaar : undefined
    if (hash) {
      const stages = await Promise.all(
        typesToFetch.map(async (type) => ({
          type,
          stage: await cachedJson<BazaarStageFile>(`${BAZAAR_STAGE_URL}${hash}/stage/${type}.json`, BAZAAR_STAGE_CACHE_CONTROL),
        })),
      )
      for (const { type, stage } of stages) {
        for (const repo of stage?.repos ?? []) {
          const pkg = repo.package
          if (!pkg?.name) continue
          const key = packageKey({ name: pkg.name, type })
          if (!wantedKeys.has(key)) continue
          const displayNames = extractLocalizedText(pkg.displayName)
          const descriptions = extractLocalizedText(pkg.description)
          if (displayNames || descriptions) {
            result.set(key, {
              displayNames: displayNames ?? {},
              descriptions: descriptions ?? {},
            })
          }
        }
      }
    }
  }

  for (const pkg of packages) {
    const key = packageKey(pkg)
    const existing = result.get(key)
    const fallbackEn = CJK_CHARS.test(pkg.displayName) ? pkg.name : pkg.displayName
    const descEnFallback = pkg.description && !CJK_CHARS.test(pkg.description) ? pkg.description : undefined
    result.set(key, {
      displayNames: {
        en: existing?.displayNames.en ?? fallbackEn,
        zh: existing?.displayNames.zh ?? pkg.displayName,
      },
      descriptions: {
        en: existing?.descriptions.en ?? descEnFallback,
        zh: existing?.descriptions.zh ?? pkg.description,
      },
    })
  }
  return result
}

/**
 * Resolve English and Chinese display names for a set of bazaar packages from
 * the official SiYuan bazaar stage catalogs.
 *
 * `summary.json` flattens `displayName` to a single Chinese-first string, so
 * this best-effort lookup recovers per-language names (`en_US`/`en`/`default`
 * for English and `zh_CN`/`zh-CN`/`zh_Hans`/`default` for Chinese). When the
 * official catalog is unavailable, English falls back to the ASCII package slug
 * whenever the summary display name contains CJK characters.
 */
export async function loadLocalizedNames(packages: readonly DeveloperPackage[], siyuanVersion?: string): Promise<Map<string, { en?: string; zh?: string }>> {
  const meta = await loadLocalizedMeta(packages, siyuanVersion)
  const result = new Map<string, { en?: string; zh?: string }>()
  for (const [key, value] of meta) result.set(key, value.displayNames)
  return result
}

/** Depth-first search of the catalog for a record pointing at this repository. */
function findInIndex(value: unknown, repo: string, key = ''): string | undefined {
  if (!value || typeof value !== 'object') return undefined
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findInIndex(item, repo, key)
      if (found) return found
    }
    return undefined
  }
  const record = value as Record<string, unknown>
  if (repoNames(record.repo).includes(repo) || repoNames(record.url).includes(repo)) return key || (typeof record.name === 'string' ? record.name : undefined)
  for (const [childKey, child] of Object.entries(record)) {
    const found = findInIndex(child, repo, childKey)
    if (found) return found
  }
  return undefined
}

/**
 * Ratings arrive either as a five-star histogram (x) or as a precomputed average
 * (a) plus count (c). Prefer the histogram because it is exact and lets the chart
 * derive both the average and the total.
 */
function rating(stats: Stats): Pick<ChartPoint, 'a' | 'c'> {
  if (stats.x?.length === 5 && stats.x.every((n) => Number.isFinite(n) && n >= 0)) {
    const c = stats.x.reduce((a, b) => a + b, 0)
    return c ? { a: stats.x.reduce((sum, n, i) => sum + n * (i + 1), 0) / c, c } : {}
  }
  return { ...(Number.isFinite(stats.a) ? { a: stats.a } : {}), ...(Number.isFinite(stats.c) ? { c: stats.c } : {}) }
}

/** Build one rich history point preserving the five-star histogram when present. */
function richRating(stats: Stats): RatingSnapshot | undefined {
  const dist = extractDistribution(stats.x)
  if (dist) {
    const count = dist.reduce((a, b) => a + b, 0)
    return count > 0 ? { average: dist.reduce((sum, n, i) => sum + n * (i + 1), 0) / count, count, distribution: dist } : undefined
  }
  if (Number.isFinite(stats.a) && Number.isFinite(stats.c) && stats.c! > 0) {
    return { average: stats.a!, count: stats.c! }
  }
  return undefined
}

function richPoint(t: number, stats: Stats): RichHistoryPoint | undefined {
  if (!Number.isFinite(t) || !Number.isFinite(stats.d) || (stats.d ?? -1) < 0) return undefined
  const dist = extractDistribution(stats.x)
  const rated = rating(stats)
  return {
    t: t * 1000,
    d: stats.d!,
    ...(rated.a !== undefined ? { a: rated.a } : {}),
    ...(rated.c !== undefined ? { c: rated.c } : {}),
    ...(dist && rated.c ? { x: dist } : {}),
  }
}

/** Build one chart point, dropping records without a valid download count. */
function point(t: number, stats: Stats): ChartPoint | undefined {
  if (!Number.isFinite(t) || !Number.isFinite(stats.d) || (stats.d ?? -1) < 0) return undefined
  return { t: t * 1000, d: stats.d, ...rating(stats) }
}

/**
 * Load complete package metadata and history (including five-star histograms,
 * 24h deltas and sparklines) for the structured chart data API.
 */
export async function loadPackageData(repo: string): Promise<PackageData> {
  const { name, summary, summaryPkg } = await resolvePackageEntry(repo)

  const detail = await loadDetail(name)
  let history: RichHistoryPoint[] = []
  let source: 'detail' | 'snapshots' = 'detail'
  let stale = false
  let usableDetail: PackageDetail | undefined
  if (detail) {
    assertSchema(detail)
    if (detail.name === name && Array.isArray(detail.history)) {
      const parsed = detail.history.map((p) => richPoint(p.t, p)).filter((p): p is RichHistoryPoint => !!p)
      if (parsed.length) {
        history = parsed
        usableDetail = detail
      }
    }
  }
  if (!usableDetail) {
    history = await loadSnapshotsRich(name)
    source = 'snapshots'
    stale = true
  }

  const canonicalParts = repoParts(usableDetail?.repo) ?? repoParts(summaryPkg?.repo) ?? repoParts(repo)
  const canonicalRepo = canonicalParts ? `${canonicalParts[0]}/${canonicalParts[1]}` : repo
  const lastPoint = history.at(-1)
  const detailRating = usableDetail?.current ? richRating(usableDetail.current) : undefined
  const summaryRated = summaryRating(summaryPkg?.rating)
  const lastPointRating =
    lastPoint && lastPoint.a !== undefined && lastPoint.c !== undefined && lastPoint.c > 0
      ? { average: lastPoint.a, count: lastPoint.c, ...(lastPoint.x ? { distribution: lastPoint.x } : {}) }
      : undefined
  const currentDownloads =
    usableDetail?.current && Number.isFinite(usableDetail.current.d) && usableDetail.current.d! >= 0
      ? usableDetail.current.d!
      : Number.isFinite(summaryPkg?.downloads) && summaryPkg!.downloads! >= 0
        ? summaryPkg!.downloads!
        : lastPoint?.d

  return {
    name,
    displayName: nonEmptyString(usableDetail?.displayName) || nonEmptyString(summaryPkg?.displayName) || name,
    description: nonEmptyString(usableDetail?.description) ?? nonEmptyString(summaryPkg?.description),
    type: normalizePackageType(usableDetail?.type) ?? normalizePackageType(summaryPkg?.type),
    repo: canonicalRepo,
    author: nonEmptyString(usableDetail?.author) ?? nonEmptyString(summaryPkg?.author),
    iconURL: nonEmptyString(usableDetail?.iconURL) ?? nonEmptyString(summaryPkg?.iconURL),
    updatedAt: unixSecondsToMs(usableDetail?.updatedAt) ?? unixSecondsToMs(summaryPkg?.updatedAt),
    current: {
      downloads: currentDownloads,
      rating:
        detailRating ??
        (summaryRated
          ? { average: summaryRated.average, count: summaryRated.count, ...(summaryRated.distribution ? { distribution: summaryRated.distribution } : {}) }
          : undefined) ??
        lastPointRating,
      downloadDelta24h: Number.isFinite(summaryPkg?.downloadDelta24h) ? summaryPkg!.downloadDelta24h : undefined,
      ratingCountDelta24h: Number.isFinite(summaryPkg?.ratingCountDelta24h) ? summaryPkg!.ratingCountDelta24h : undefined,
    },
    sparklineDownloads: extractNumberArray(summaryPkg?.sparklineDownloads),
    sparklineAverage: extractNumberArray(summaryPkg?.sparklineAverage),
    history,
    source,
    stale,
    upstreamSchema: DATA_SCHEMA,
    summaryMeta: extractSummaryMeta(summary),
  }
}

/**
 * Per-package detail from the mirror, then the primary host; undefined when both
 * fail so the caller can replay snapshots instead.
 */
async function loadDetail(name: string): Promise<PackageDetail | undefined> {
  const file = `${encodeURIComponent(name)}.json`
  try {
    return await json<PackageDetail>(`${PACKAGE_MIRROR_URL}${file}`)
  } catch {
    try {
      return await json<PackageDetail>(`${PACKAGE_URL}${file}`)
    } catch {
      return undefined
    }
  }
}

/**
 * Preferred path: the generated per-package history for the resolved name.
 *
 * Falls back to raw snapshots when that document is missing or malformed, and
 * flags the result as stale so the SVG can advertise the degraded source. A
 * schema bump is checked outside that fallback: it is a contract change, not an
 * outage, so fields of unverified meaning must not be rendered from snapshots
 * instead.
 */
export async function loadPackage(repo: string): Promise<PackageHistory> {
  const { name } = await resolvePackageEntry(repo)
  const detail = await loadDetail(name)
  if (detail) {
    assertSchema(detail)
    if (detail.name === name && Array.isArray(detail.history)) {
      const history = detail.history.map((p) => point(p.t, p)).filter((p): p is ChartPoint => !!p)
      if (history.length) return { name, displayName: detail.displayName || name, history }
    }
  }
  return { name, displayName: name, history: await loadSnapshots(name), stale: true }
}

interface SnapshotEvent {
  t: number
  full: boolean
  stats?: Stats
}

/** Parse one JSONL snapshot line, retaining only full resets or records for `name`. */
function parseSnapshotLine(line: string, name: string, events: SnapshotEvent[]): void {
  if (!line.trim()) return
  let snapshot: Snapshot
  try {
    snapshot = JSON.parse(line)
  } catch {
    throw new ChartError('historyMalformed')
  }
  if (!Number.isFinite(snapshot.t) || !snapshot.p || typeof snapshot.p !== 'object') return
  const stats = snapshot.p[name]
  if (snapshot.full || stats) {
    events.push({ t: snapshot.t, full: Boolean(snapshot.full), stats })
  }
}

/** Stream one monthly snapshot file line by line, enforcing MAX_SNAPSHOT_BYTES incrementally. */
async function readSnapshotMonth(month: string, name: string): Promise<SnapshotEvent[]> {
  const response = await get(`${RAW_URL}/${month}.jsonl`)
  if (response.status === 404) {
    await response.body?.cancel().catch(() => {})
    return []
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw new ChartError('historyUnavailable', { status: response.status })
  }
  const lengthHeader = response.headers.get('content-length')
  if (lengthHeader !== null && Number(lengthHeader) > MAX_SNAPSHOT_BYTES) {
    await response.body?.cancel().catch(() => {})
    throw new ChartError('historyTooLarge')
  }
  const events: SnapshotEvent[] = []
  if (!response.body) {
    const text = await response.text()
    if (new TextEncoder().encode(text).byteLength > MAX_SNAPSHOT_BYTES) throw new ChartError('historyTooLarge')
    for (const line of text.split('\n')) parseSnapshotLine(line, name, events)
    return events
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let totalBytes = 0
  let remainder = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value?.byteLength) continue
      totalBytes += value.byteLength
      if (totalBytes > MAX_SNAPSHOT_BYTES) {
        await reader.cancel().catch(() => {})
        throw new ChartError('historyTooLarge')
      }
      const chunkText = remainder + decoder.decode(value, { stream: true })
      const lines = chunkText.split('\n')
      remainder = lines.pop() ?? ''
      for (const line of lines) parseSnapshotLine(line, name, events)
    }
    const tail = remainder + decoder.decode()
    if (tail) parseSnapshotLine(tail, name, events)
  } catch (cause) {
    await reader.cancel().catch(() => {})
    throw cause
  }
  return events
}

/** Map an array with bounded concurrency while preserving output order. */
async function mapWithConcurrency<T, R>(items: readonly T[], concurrency: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let nextIndex = 0
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++
      results[index] = await worker(items[index]!)
    }
  })
  await Promise.all(workers)
  return results
}

/**
 * Replay monthly snapshots as a sparse change log, preserving five-star
 * histograms for the structured data API.
 */
async function loadSnapshotsRich(name: string): Promise<RichHistoryPoint[]> {
  const now = new Date()
  const months: string[] = []
  // Upstream history began in August 2026, so the first monthly file is 2026-08
  // (month index 7); a month that upstream has not published yet answers 404 and
  // is skipped below.
  for (let year = 2026, month = 7; year < now.getUTCFullYear() || (year === now.getUTCFullYear() && month <= now.getUTCMonth());) {
    months.push(`${year}-${String(month + 1).padStart(2, '0')}`)
    if (++month === 12) {
      month = 0
      year++
    }
  }
  const monthEvents = await mapWithConcurrency(months, SNAPSHOT_CONCURRENCY, (month) => readSnapshotMonth(month, name))
  const history: RichHistoryPoint[] = []
  let current: RichHistoryPoint | undefined
  for (const events of monthEvents) {
    for (const event of events) {
      if (event.full) current = undefined
      const stats = event.stats
      if (stats) {
        // Snapshots never carry `a` / `c`: upstream derives both from `x`, so only a
        // histogram is authoritative in a snapshot row and any `a` / `c` is invalid.
        const next = richPoint(event.t, {
          d: stats.d ?? current?.d,
          ...(stats.x ? { x: stats.x } : current?.x ? { x: current.x } : { a: current?.a, c: current?.c }),
        })
        if (next) {
          current = next
          history.push(next)
        }
      }
    }
  }
  return history
}

/**
 * Replay monthly snapshots as a sparse change log.
 *
 * Each line is one collection run and only changed fields are present, so a
 * `full` record resets the carried ratings. Missing ratings keep the last known
 * value, and the months are fetched in parallel.
 */
async function loadSnapshots(name: string): Promise<ChartPoint[]> {
  return (await loadSnapshotsRich(name)).map(({ t, d, a, c }) => ({
    t,
    d,
    ...(a !== undefined ? { a } : {}),
    ...(c !== undefined ? { c } : {}),
  }))
}
