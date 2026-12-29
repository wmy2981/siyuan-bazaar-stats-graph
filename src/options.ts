/**
 * Query-string parsing for the chart endpoint.
 *
 * Every rejection is a ChartError with a localisable code rather than a TypeError,
 * because the Worker renders those as SVG and a broken embed stays readable.
 */
import { ChartError, type PackageType } from './data'
import type { ChartLanguage, ChartOptions, Metric, Theme } from './chart'
import type { DeveloperCardOptions, DeveloperHideSection, DeveloperLayout } from './developer'

/** Metrics the metrics parameter accepts, in the order they are drawn and listed. */
const metrics: Metric[] = ['downloads', 'rating', 'ratings']
/** Themes the SVG route accepts; the PNG route rejects `auto`, see parseOptions(). */
const themes: Theme[] = ['light', 'dark', 'auto', 'transparent']
/** Range names to day counts; `all` means the whole history and maps to undefined. */
const ranges: Record<string, number | undefined> = { '30d': 30, '90d': 90, '1y': 365, all: undefined }
/** Package types accepted by the developer card `type` filter. */
export const packageTypes: readonly PackageType[] = ['plugins', 'themes', 'widgets', 'icons', 'templates']
/** Layout modes accepted by the developer card `layout` parameter. */
export const developerLayouts: readonly DeveloperLayout[] = ['full', 'compact']
/** Optional sections accepted by the developer card `hide` parameter. */
export const developerHideSections: readonly DeveloperHideSection[] = ['avatar', 'rating', 'delta', 'types', 'packages']
/** Sort orders accepted by the developer structured data endpoint `sort` parameter. */
export const developerSorts = ['downloads', 'rating', 'ratings', 'delta24h', 'updated', 'name'] as const
export type DeveloperSort = (typeof developerSorts)[number]

/**
 * Query parameters the chart endpoints accept. Anything else is an error, so this
 * list is the contract the OpenAPI description documents (src/openapi.yaml).
 */
export const queryParameters = ['metrics', 'theme', 'lang', 'width', 'height', 'title', 'legend', 'grid', 'area', 'updated', 'range', 'start', 'end'] as const

/**
 * Query parameters the developer profile card endpoints accept. Anything else is
 * rejected; src/openapi.yaml mirrors this list.
 */
export const developerQueryParameters = ['layout', 'type', 'limit', 'hide', 'name', 'icons', 'theme', 'lang', 'width', 'height', 'title', 'updated'] as const

/**
 * Query parameters the chart structured data endpoint accepts. Anything else is
 * rejected; src/openapi.yaml mirrors this list.
 */
export const chartDataQueryParameters = ['metrics', 'range', 'start', 'end', 'lang'] as const

/**
 * Query parameters the developer structured data endpoint accepts. Anything else
 * is rejected; src/openapi.yaml mirrors this list.
 */
export const developerDataQueryParameters = ['type', 'sort', 'limit', 'lang'] as const

/** Normalised options for GET /api/data/chart/{owner}/{repo}. */
export interface ChartDataOptions {
  owner: string
  repo: string
  fullRepo: string
  metrics: Metric[]
  range: '30d' | '90d' | '1y' | 'all' | 'custom'
  start?: number
  end?: number
  lang: ChartLanguage
}

/** Normalised options for GET /api/data/developer/{owner}. */
export interface DeveloperDataOptions {
  owner: string
  types?: PackageType[]
  sort: DeveloperSort
  limit?: number
  lang: ChartLanguage
}

/**
 * `png` marks the raster route, which cannot follow the reader: there the theme
 * defaults to `light` and an explicit `auto` is rejected.
 */
export function parseOptions(url: URL, png = false): ChartOptions & { start?: number; end?: number } {
  const allowed = new Set<string>(queryParameters)
  for (const name of url.searchParams.keys()) if (!allowed.has(name)) throw new ChartError('unknownParameter', { name })
  /** Read a parameter once; repetition is rejected instead of silently ignored. */
  const one = (name: string) => {
    const values = url.searchParams.getAll(name)
    if (values.length > 1) throw new ChartError('repeatedParameter', { name })
    return values[0]
  }
  const metricParam = one('metrics') || 'downloads'
  const selected = [...new Set(metricParam.split(',').map((v) => v.trim()))]
  if (!selected.length || selected.some((v) => !metrics.includes(v as Metric))) throw new ChartError('unknownMetric')
  const theme = one('theme') || (png ? 'light' : 'auto')
  if (!themes.includes(theme as Theme)) throw new ChartError('unknownTheme')
  // A raster is frozen once rendered, so it cannot resolve auto the way the SVG does.
  if (png && theme === 'auto') throw new ChartError('unknownPngTheme')
  const lang = one('lang') || 'auto'
  if (lang !== 'en' && lang !== 'zh' && lang !== 'auto') throw new ChartError('unknownLanguage')
  /** Numeric parameters are whole numbers inside an explicit range. */
  const number = (name: string, fallback: number, min: number, max: number) => {
    const raw = one(name)
    if (!raw) return fallback
    if (!/^\d+$/.test(raw)) throw new ChartError('wholeNumberParameter', { name, min, max })
    const value = Number(raw)
    if (value < min || value > max) throw new ChartError('outOfRangeParameter', { name, min, max })
    return value
  }
  /** Boolean parameters accept only the literal true or false. */
  const bool = (name: string, fallback: boolean) => {
    const raw = one(name)
    if (!raw) return fallback
    if (raw !== 'true' && raw !== 'false') throw new ChartError('booleanParameter', { name })
    return raw === 'true'
  }
  const range = one('range') || 'all'
  if (!(range in ranges)) throw new ChartError('unknownRange')
  /**
   * Dates are UTC days and independent: an omitted bound stays open, so start
   * alone runs to the newest observation and end alone covers everything up to
   * that day. An end date includes the whole day.
   */
  const parseDate = (name: string, end = false) => {
    const raw = one(name)
    if (!raw) return undefined
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw)
    const time = match ? Date.UTC(+match[1]!, +match[2]! - 1, +match[3]!) : NaN
    if (!match || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== raw) throw new ChartError('invalidDateParameter', { name })
    return Math.floor(time / 1000) + (end ? 86399 : 0)
  }
  const start = parseDate('start')
  const end = parseDate('end', true)
  if ((start !== undefined || end !== undefined) && range !== 'all') throw new ChartError('conflictingDateFilters')
  if (start !== undefined && end !== undefined && start > end) throw new ChartError('reversedDateRange')
  const days = ranges[range]
  const rangeEnd = end ?? Math.floor(Date.now() / 1000)
  return {
    width: number('width', 800, 320, 1600),
    height: number('height', 400, 200, 1000),
    theme: theme as Theme,
    metrics: selected as Metric[],
    lang: lang as ChartLanguage,
    title: bool('title', true),
    legend: bool('legend', true),
    grid: bool('grid', true),
    area: bool('area', false),
    updated: bool('updated', true),
    start: start ?? (days ? rangeEnd - days * 86400 : undefined),
    end,
    // Both /api/chart and /api/png/chart end with the owner/repo pair.
    repo: url.pathname.split('/').filter(Boolean).slice(-2).join('/'),
  }
}

/**
 * Restrict a history to a time window.
 *
 * Both bounds are optional: an open side keeps that end of the history, so
 * start-only runs to the newest observation and end-only from the first one.
 * When the window starts after the first observation, the last value before the
 * window is repeated at the boundary so cumulative metrics still read correctly
 * from the left edge of the chart.
 */
export function sliceHistory<T extends { t: number }>(history: T[], start?: number, end?: number): T[] {
  const filtered = history.filter((p) => (start === undefined || p.t >= start) && (end === undefined || p.t <= end))
  // A point exactly on the boundary already carries its own value, so a baseline
  // copy would leave two observations at the same instant.
  if (start !== undefined && filtered.length && filtered[0]!.t > start) {
    const baseline = history.findLast((p) => p.t < start)
    if (baseline) filtered.unshift({ ...baseline, t: start })
  }
  return filtered
}

/**
 * Variant of sliceHistory() that tags whether the leading boundary point was
 * carried forward synthetically, so structured JSON callers can distinguish
 * direct observations from window-start baselines.
 */
export function sliceHistoryWithBaseline<T extends { t: number }>(
  history: T[],
  start?: number,
  end?: number,
): { points: (T & { synthetic: boolean })[]; hasBoundaryBaseline: boolean } {
  const filtered = history.filter((p) => (start === undefined || p.t >= start) && (end === undefined || p.t <= end)).map((p) => ({ ...p, synthetic: false }))
  let hasBoundaryBaseline = false
  if (start !== undefined && filtered.length && filtered[0]!.t > start) {
    const baseline = history.findLast((p) => p.t < start)
    if (baseline) {
      filtered.unshift({ ...baseline, t: start, synthetic: true })
      hasBoundaryBaseline = true
    }
  }
  return { points: filtered, hasBoundaryBaseline }
}

/**
 * Query-string parsing for GET /api/data/chart/{owner}/{repo}.
 *
 * Unlike the chart image routes, this endpoint defaults to all three metrics
 * (`downloads,rating,ratings`) so callers receive the complete dataset out of
 * the box, and accepts only data-shaping parameters.
 */
export function parseChartDataOptions(url: URL): ChartDataOptions {
  const allowed = new Set<string>(chartDataQueryParameters)
  for (const name of url.searchParams.keys()) if (!allowed.has(name)) throw new ChartError('unknownChartDataParameter', { name })
  const one = (name: string) => {
    const values = url.searchParams.getAll(name)
    if (values.length > 1) throw new ChartError('repeatedParameter', { name })
    return values[0]
  }
  const metricParam = one('metrics') || 'downloads,rating,ratings'
  const selected = [...new Set(metricParam.split(',').map((v) => v.trim()))]
  if (!selected.length || selected.some((v) => !metrics.includes(v as Metric))) throw new ChartError('unknownMetric')
  const lang = one('lang') || 'auto'
  if (lang !== 'en' && lang !== 'zh' && lang !== 'auto') throw new ChartError('unknownLanguage')
  const range = one('range') || 'all'
  if (!(range in ranges)) throw new ChartError('unknownRange')
  const parseDate = (name: string, end = false) => {
    const raw = one(name)
    if (!raw) return undefined
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw)
    const time = match ? Date.UTC(+match[1]!, +match[2]! - 1, +match[3]!) : NaN
    if (!match || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== raw) throw new ChartError('invalidDateParameter', { name })
    return Math.floor(time / 1000) + (end ? 86399 : 0)
  }
  const start = parseDate('start')
  const end = parseDate('end', true)
  if ((start !== undefined || end !== undefined) && range !== 'all') throw new ChartError('conflictingDateFilters')
  if (start !== undefined && end !== undefined && start > end) throw new ChartError('reversedDateRange')
  const days = ranges[range]
  const rangeEnd = end ?? Math.floor(Date.now() / 1000)
  const segments = url.pathname.split('/').filter(Boolean)
  const owner = segments.at(-2) ?? ''
  const repo = segments.at(-1) ?? ''
  return {
    owner,
    repo,
    fullRepo: `${owner}/${repo}`,
    metrics: selected as Metric[],
    range: start !== undefined || end !== undefined ? 'custom' : (range as '30d' | '90d' | '1y' | 'all'),
    start: start ?? (days ? rangeEnd - days * 86400 : undefined),
    end,
    lang: lang as ChartLanguage,
  }
}

/**
 * Query-string parsing for GET /api/data/developer/{owner}.
 *
 * Returns all matching packages by default (`limit` omitted) and lets callers
 * filter by category, choose a sort order, or cap the returned package list.
 */
export function parseDeveloperDataOptions(url: URL): DeveloperDataOptions {
  const allowed = new Set<string>(developerDataQueryParameters)
  for (const name of url.searchParams.keys()) if (!allowed.has(name)) throw new ChartError('unknownDeveloperDataParameter', { name })
  const one = (name: string) => {
    const values = url.searchParams.getAll(name)
    if (values.length > 1) throw new ChartError('repeatedParameter', { name })
    return values[0]
  }
  const typeParam = one('type')
  let types: PackageType[] | undefined
  if (typeParam !== undefined && typeParam !== '') {
    const selected = [...new Set(typeParam.split(',').map((v) => v.trim()))]
    if (!selected.length || selected.some((v) => !packageTypes.includes(v as PackageType))) throw new ChartError('unknownType')
    types = packageTypes.filter((value) => selected.includes(value))
  }
  const sort = one('sort') || 'downloads'
  if (!developerSorts.includes(sort as DeveloperSort)) throw new ChartError('unknownSort')
  const lang = one('lang') || 'auto'
  if (lang !== 'en' && lang !== 'zh' && lang !== 'auto') throw new ChartError('unknownLanguage')
  const rawLimit = one('limit')
  let limit: number | undefined
  if (rawLimit !== undefined && rawLimit !== '') {
    if (!/^\d+$/.test(rawLimit)) throw new ChartError('wholeNumberParameter', { name: 'limit', min: 1, max: 100 })
    const value = Number(rawLimit)
    if (value < 1 || value > 100) throw new ChartError('outOfRangeParameter', { name: 'limit', min: 1, max: 100 })
    limit = value
  }
  return {
    owner: url.pathname.split('/').filter(Boolean).at(-1) ?? '',
    types,
    sort: sort as DeveloperSort,
    limit,
    lang: lang as ChartLanguage,
  }
}

/**
 * Query-string parsing for the developer profile card endpoints.
 *
 * Mirrors parseOptions(): unknown or repeated parameters fail visibly as a
 * ChartError, and the PNG route rejects `theme=auto` with a `light` default.
 */
export function parseDeveloperOptions(url: URL, png = false): DeveloperCardOptions {
  const allowed = new Set<string>(developerQueryParameters)
  for (const name of url.searchParams.keys()) if (!allowed.has(name)) throw new ChartError('unknownDeveloperParameter', { name })
  const one = (name: string) => {
    const values = url.searchParams.getAll(name)
    if (values.length > 1) throw new ChartError('repeatedParameter', { name })
    return values[0]
  }
  const layout = one('layout') || 'full'
  if (!developerLayouts.includes(layout as DeveloperLayout)) throw new ChartError('unknownLayout')

  const typeParam = one('type')
  let types: PackageType[] | undefined
  if (typeParam !== undefined && typeParam !== '') {
    const selected = [...new Set(typeParam.split(',').map((v) => v.trim()))]
    if (!selected.length || selected.some((v) => !packageTypes.includes(v as PackageType))) throw new ChartError('unknownType')
    types = packageTypes.filter((value) => selected.includes(value))
  }

  const hideParam = one('hide')
  let hide: DeveloperHideSection[] = []
  if (hideParam !== undefined && hideParam !== '') {
    const selected = [...new Set(hideParam.split(',').map((v) => v.trim()))]
    if (!selected.length || selected.some((v) => !developerHideSections.includes(v as DeveloperHideSection))) throw new ChartError('unknownHide')
    hide = developerHideSections.filter((value) => selected.includes(value))
  }

  const nameRaw = one('name')
  let displayName: string | undefined
  if (nameRaw !== undefined && nameRaw !== '') {
    const trimmed = nameRaw.trim()
    if (!trimmed || trimmed.length > 60 || /[\u0000-\u001f\u007f]/.test(trimmed)) throw new ChartError('invalidName')
    displayName = trimmed
  }

  const theme = one('theme') || (png ? 'light' : 'auto')
  if (!themes.includes(theme as Theme)) throw new ChartError('unknownTheme')
  if (png && theme === 'auto') throw new ChartError('unknownPngTheme')
  const lang = one('lang') || 'auto'
  if (lang !== 'en' && lang !== 'zh' && lang !== 'auto') throw new ChartError('unknownLanguage')

  const number = (name: string, fallback: number, min: number, max: number) => {
    const raw = one(name)
    if (!raw) return fallback
    if (!/^\d+$/.test(raw)) throw new ChartError('wholeNumberParameter', { name, min, max })
    const value = Number(raw)
    if (value < min || value > max) throw new ChartError('outOfRangeParameter', { name, min, max })
    return value
  }
  const optionalNumber = (name: string, min: number, max: number): number | undefined => {
    const raw = one(name)
    if (!raw) return undefined
    if (!/^\d+$/.test(raw)) throw new ChartError('wholeNumberParameter', { name, min, max })
    const value = Number(raw)
    if (value < min || value > max) throw new ChartError('outOfRangeParameter', { name, min, max })
    return value
  }
  const bool = (name: string, fallback: boolean) => {
    const raw = one(name)
    if (!raw) return fallback
    if (raw !== 'true' && raw !== 'false') throw new ChartError('booleanParameter', { name })
    return raw === 'true'
  }

  return {
    owner: url.pathname.split('/').filter(Boolean).at(-1) ?? '',
    layout: layout as DeveloperLayout,
    types,
    limit: number('limit', 5, 1, 10),
    hide,
    name: displayName,
    icons: bool('icons', false),
    theme: theme as Theme,
    lang: lang as ChartLanguage,
    width: number('width', 540, 320, 1600),
    height: optionalNumber('height', 140, 1000),
    title: bool('title', true),
    updated: bool('updated', true),
  }
}

/** Build a sorted, default-stripped query string from key/value pairs. */
function canonicalQuery(entries: [string, string][]): string {
  if (!entries.length) return ''
  const params = new URLSearchParams()
  for (const [key, value] of entries.sort((a, b) => a[0].localeCompare(b[0]))) {
    params.set(key, value)
  }
  return `?${params.toString()}`
}

/** Canonical cache URL for /api/chart/{owner}/{repo} and /api/png/chart/{owner}/{repo}. */
export function canonicalChartUrl(origin: string, isPng: boolean, owner: string, repo: string, options: ChartOptions, rawUrl: URL): string {
  const entries: [string, string][] = []
  const defaultTheme: Theme = isPng ? 'light' : 'auto'
  const metricsValue = options.metrics.join(',')
  if (metricsValue !== 'downloads') entries.push(['metrics', metricsValue])
  if (options.theme !== defaultTheme) entries.push(['theme', options.theme])
  if (options.lang !== 'auto') entries.push(['lang', options.lang])
  if (options.width !== 800) entries.push(['width', String(options.width)])
  if (options.height !== 400) entries.push(['height', String(options.height)])
  if (!options.title) entries.push(['title', 'false'])
  if (!options.legend) entries.push(['legend', 'false'])
  if (!options.grid) entries.push(['grid', 'false'])
  if (options.area) entries.push(['area', 'true'])
  if (options.updated === false) entries.push(['updated', 'false'])
  const rawRange = rawUrl.searchParams.get('range')
  if (rawRange && rawRange !== 'all') entries.push(['range', rawRange])
  const rawStart = rawUrl.searchParams.get('start')
  if (rawStart) entries.push(['start', rawStart])
  const rawEnd = rawUrl.searchParams.get('end')
  if (rawEnd) entries.push(['end', rawEnd])
  const prefix = isPng ? '/api/png/chart' : '/api/chart'
  return `${origin}${prefix}/${owner.toLowerCase()}/${repo.toLowerCase()}${canonicalQuery(entries)}`
}

/** Canonical cache URL for /api/developer/{owner} and /api/png/developer/{owner}. */
export function canonicalDeveloperUrl(origin: string, isPng: boolean, owner: string, options: DeveloperCardOptions): string {
  const entries: [string, string][] = []
  const defaultTheme: Theme = isPng ? 'light' : 'auto'
  if (options.layout !== 'full') entries.push(['layout', options.layout])
  if (options.types?.length) entries.push(['type', options.types.join(',')])
  if (options.limit !== 5) entries.push(['limit', String(options.limit)])
  if (options.hide.length) entries.push(['hide', options.hide.join(',')])
  if (options.name !== undefined) entries.push(['name', options.name])
  if (options.icons) entries.push(['icons', 'true'])
  if (options.theme !== defaultTheme) entries.push(['theme', options.theme])
  if (options.lang !== 'auto') entries.push(['lang', options.lang])
  if (options.width !== 540) entries.push(['width', String(options.width)])
  if (options.height !== undefined) entries.push(['height', String(options.height)])
  if (!options.title) entries.push(['title', 'false'])
  if (!options.updated) entries.push(['updated', 'false'])
  const prefix = isPng ? '/api/png/developer' : '/api/developer'
  return `${origin}${prefix}/${owner.toLowerCase()}${canonicalQuery(entries)}`
}

/** Canonical cache and self URL for /api/data/chart/{owner}/{repo}. */
export function canonicalChartDataUrl(origin: string, owner: string, repo: string, options: ChartDataOptions, rawUrl: URL): string {
  const entries: [string, string][] = []
  const metricsValue = options.metrics.join(',')
  if (metricsValue !== 'downloads,rating,ratings') entries.push(['metrics', metricsValue])
  if (options.range === '30d' || options.range === '90d' || options.range === '1y') entries.push(['range', options.range])
  const rawStart = rawUrl.searchParams.get('start')
  if (rawStart) entries.push(['start', rawStart])
  const rawEnd = rawUrl.searchParams.get('end')
  if (rawEnd) entries.push(['end', rawEnd])
  if (options.lang !== 'auto') entries.push(['lang', options.lang])
  return `${origin}/api/data/chart/${owner.toLowerCase()}/${repo.toLowerCase()}${canonicalQuery(entries)}`
}

/** Canonical cache and self URL for /api/data/developer/{owner}. */
export function canonicalDeveloperDataUrl(origin: string, owner: string, options: DeveloperDataOptions): string {
  const entries: [string, string][] = []
  if (options.types?.length) entries.push(['type', options.types.join(',')])
  if (options.sort !== 'downloads') entries.push(['sort', options.sort])
  if (options.limit !== undefined) entries.push(['limit', String(options.limit)])
  if (options.lang !== 'auto') entries.push(['lang', options.lang])
  return `${origin}/api/data/developer/${owner.toLowerCase()}${canonicalQuery(entries)}`
}
