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
