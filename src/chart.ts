/**
 * Renders repository history as a self-contained, static SVG.
 *
 * Nothing here may reference scripts, external assets or hover state: the output is
 * served as an image and cached by GitHub's image proxy.
 */
export type Metric = 'downloads' | 'rating' | 'ratings'
/** `transparent` drops the card; the fixed themes paint it opaquely. */
export type Theme = 'light' | 'dark' | 'auto' | 'transparent'
export type ChartLanguage = 'en' | 'zh' | 'auto'
type ResolvedLanguage = Exclude<ChartLanguage, 'auto'>

/** One observation: Unix milliseconds plus whichever metrics were recorded. */
export interface ChartPoint {
  t: number
  d?: number
  a?: number
  c?: number
}

/** Normalised chart parameters, already validated by parseOptions(). */
export interface ChartOptions {
  width: number
  height: number
  theme: Theme
  metrics: Metric[]
  title: boolean
  legend: boolean
  grid: boolean
  area: boolean
  /** Whether to show the upstream last-updated line; omitted means true. */
  updated?: boolean
  /**
   * Upstream last-observation time in Unix milliseconds, taken from the full
   * history rather than the rendered slice. Omitted falls back to the newest
   * rendered point so direct callers keep working.
   */
  lastUpdated?: number
  lang: ChartLanguage
  repo: string
  /**
   * Omit the palette background card and the background-coloured decorations so
   * a rasteriser can emit a genuinely transparent image. Query callers set it
   * with `theme=transparent`; the PNG route sets it directly after resolving the
   * theme to a fixed palette. See src/png.ts.
   */
  transparent?: boolean
  /**
   * Fill the card edge to edge instead of rounding its corners, so a raster has
   * no partly transparent pixels for an image viewer to tint. The PNG route sets
   * it for a fixed theme. See src/png.ts.
   */
  squareCard?: boolean
}

/** A metric value resolved from a ChartPoint, tagged with its index in the history. */
type Datum = { t: number; value: number; index: number }
/** A run of consecutive observations; a gap in the data starts a new segment. */
type Segment = { start: number; points: Datum[] }
/** Value range and tick positions for a single axis. */
type Scale = { min: number; max: number; ticks: number[] }

/** System font stack: no webfont request, so the SVG stays self-contained. */
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif"
/** Legend geometry, shared by the row layout and the renderer. */
const LEGEND_LINE_WIDTH = 12
const LEGEND_TEXT_OFFSET = 18
const LEGEND_ITEM_GAP = 22
const LEGEND_ROW_HEIGHT = 15
/** Last-updated line geometry: small muted text in the bottom-right corner. */
const UPDATED_FONT_SIZE = 9.5
const UPDATED_ROW_HEIGHT = 15
const UPDATED_GAP = 16
/** Supported metrics in rendering order validation. */
const METRICS: ReadonlySet<Metric> = new Set<Metric>(['downloads', 'rating', 'ratings'])
/**
 * Dotted style for the ratings count line when it shares the right axis with the
 * rating average.
 *
 * A near-zero dash with round caps renders as a row of small, even dots instead
 * of long butt-capped dashes, which looked hand-drawn and hid the line
 * underneath for long stretches. Dots repeat every 6.5 units, so where the two
 * right-axis lines coincide the solid rating line stays visible in the gaps and
 * the orange dots stay visible on top. The legend swatch reuses this exact
 * pattern and cap so legend and line always match.
 */
const RATINGS_DASHARRAY = '0.5 6'
/**
 * Width of the background-coloured halo drawn under every line.
 *
 * Halos are emitted for all series before any line, so a halo never erases
 * another metric's line; it only lifts the lines off the grid and the downloads
 * area fill, keeping crossing or coinciding lines crisp in both themes.
 */
const HALO_STROKE_WIDTH = 5
/** Axis labels; both languages are inlined because auto ships one document. */
const LABELS: Record<Metric, { en: string; zh: string }> = {
  downloads: { en: 'Downloads', zh: '下载量' },
  rating: { en: 'Rating', zh: '评分' },
  ratings: { en: 'Ratings', zh: '评分数' },
}

/**
 * Theme palettes aligned with GitHub Primer and SiYuan (Daylight & Midnight).
 * The automatic theme emits both and switches with prefers-color-scheme.
 */
type PaletteKey = 'background' | 'border' | 'foreground' | 'title' | 'grid' | 'axis' | 'muted' | Metric
const PALETTE: Record<'light' | 'dark', Record<PaletteKey, string>> = {
  light: {
    background: '#ffffff',
    border: '#d1d9e0',
    foreground: '#59636e',
    title: '#1f2328',
    grid: '#eaeef2',
    axis: '#d1d9e0',
    muted: '#6e7781',
    downloads: '#0969da',
    rating: '#8250df',
    ratings: '#d16914',
  },
  dark: {
    background: '#0d1117',
    border: '#30363d',
    foreground: '#9198a1',
    title: '#f0f6fc',
    grid: '#21262d',
    axis: '#30363d',
    muted: '#7d8590',
    downloads: '#58a6ff',
    rating: '#bc8cff',
    ratings: '#f0a342',
  },
}
const ERROR_ACCENT = {
  light: { badge: '#ffebe9', icon: '#cf222e' },
  dark: { badge: '#3b1c20', icon: '#f85149' },
} as const
/**
 * Both palettes are declared as CSS custom properties on the root element and
 * switched with a prefers-color-scheme media query, so one cached document can
 * serve readers in either appearance without a second request.
 */
const AUTO_STYLE = `<style>svg{--chart-background:${PALETTE.light.background};--chart-border:${PALETTE.light.border};--chart-foreground:${PALETTE.light.foreground};--chart-title:${PALETTE.light.title};--chart-grid:${PALETTE.light.grid};--chart-axis:${PALETTE.light.axis};--chart-muted:${PALETTE.light.muted};--chart-downloads:${PALETTE.light.downloads};--chart-rating:${PALETTE.light.rating};--chart-ratings:${PALETTE.light.ratings}}.chart-background{fill:var(--chart-background)}.chart-card{fill:var(--chart-background);stroke:var(--chart-border)}.chart-border{stroke:var(--chart-border)}.chart-foreground{fill:var(--chart-foreground)}.chart-title{fill:var(--chart-title)}.chart-grid{stroke:var(--chart-grid)}.chart-axis{stroke:var(--chart-axis)}.chart-muted{fill:var(--chart-muted)}.chart-ring{stroke:var(--chart-background)}.chart-line-downloads{stroke:var(--chart-downloads)}.chart-line-rating{stroke:var(--chart-rating)}.chart-line-ratings{stroke:var(--chart-ratings)}.chart-fill-downloads{fill:var(--chart-downloads)}.chart-fill-rating{fill:var(--chart-rating)}.chart-fill-ratings{fill:var(--chart-ratings)}@media (prefers-color-scheme:dark){svg{--chart-background:${PALETTE.dark.background};--chart-border:${PALETTE.dark.border};--chart-foreground:${PALETTE.dark.foreground};--chart-title:${PALETTE.dark.title};--chart-grid:${PALETTE.dark.grid};--chart-axis:${PALETTE.dark.axis};--chart-muted:${PALETTE.dark.muted};--chart-downloads:${PALETTE.dark.downloads};--chart-rating:${PALETTE.dark.rating};--chart-ratings:${PALETTE.dark.ratings}}}</style>`
const ERROR_AUTO_STYLE = `<style>svg{--chart-background:${PALETTE.light.background};--chart-border:${PALETTE.light.border};--chart-foreground:${PALETTE.light.foreground};--chart-title:${PALETTE.light.title};--chart-error-badge:${ERROR_ACCENT.light.badge};--chart-error-icon:${ERROR_ACCENT.light.icon}}.chart-card{fill:var(--chart-background);stroke:var(--chart-border)}.chart-foreground{fill:var(--chart-foreground)}.chart-title{fill:var(--chart-title)}.chart-error-badge{fill:var(--chart-error-badge)}.chart-error-icon{fill:var(--chart-error-icon)}@media (prefers-color-scheme:dark){svg{--chart-background:${PALETTE.dark.background};--chart-border:${PALETTE.dark.border};--chart-foreground:${PALETTE.dark.foreground};--chart-title:${PALETTE.dark.title};--chart-error-badge:${ERROR_ACCENT.dark.badge};--chart-error-icon:${ERROR_ACCENT.dark.icon}}}</style>`

/**
 * Themes that let one cached document follow the reader: `auto` switches the
 * card, text and grid between light and dark, `transparent` keeps that switch
 * for text and grid but paints no background at all.
 */
const followsReader = (theme: Theme): boolean => theme === 'auto' || theme === 'transparent'
/** A transparent chart omits its card and every background-coloured decoration. */
const isTransparent = (options: ChartOptions): boolean => options.transparent === true || options.theme === 'transparent'

/** Escape text before it is interpolated into SVG markup. */
const escapeXml = (value: unknown): string =>
  String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;')
/** Round coordinates to two decimals: precise enough, and it keeps the markup small. */
const num = (value: number): string => String(Math.round(value * 100) / 100)
/** Render timestamps as UTC dates, matching how the upstream data is bucketed. */
const date = (timestamp: number): string => new Date(timestamp).toISOString().slice(0, 10)
/** Render a timestamp as a full UTC date-time, precise to the second. */
const dateTime = (timestamp: number): string => `${new Date(timestamp).toISOString().slice(0, 19).replace('T', ' ')} UTC`
/** Axis and legend values: integers stay bare, fractions keep two decimals. */
const formatValue = (value: number): string => (Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100))

/**
 * Pick a "nice" axis step (1, 2 or 5 times a power of ten) so a count axis keeps
 * roughly four ticks no matter how large the values are.
 */
function scaleCounts(values: number[]): Scale {
  const largest = Math.max(0, ...values)
  if (largest === 0) return { min: 0, max: 1, ticks: [0, 1] }
  const rough = largest / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const fraction = rough / power
  const step = (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * power
  const max = Math.ceil(largest / step) * step
  const ticks: number[] = []
  for (let value = 0; value <= max + step / 2; value += step) ticks.push(value)
  return { min: 0, max, ticks }
}

/** Keep first/last, global extrema, and local extrema in the remaining time buckets. */
function sample(data: Datum[], limit = 500): Datum[] {
  if (data.length <= limit) return data
  const low = data.reduce((best, point, index) => (point.value < data[best].value ? index : best), 0)
  const high = data.reduce((best, point, index) => (point.value > data[best].value ? index : best), 0)
  const forced = new Set([0, data.length - 1, low, high])
  const remaining = data.map((_, index) => index).filter((index) => !forced.has(index))
  const slots = Math.max(0, limit - forced.size)
  const buckets = Math.max(1, Math.floor(slots / 2))
  for (let bucket = 0; bucket < buckets && slots > 0; bucket++) {
    const start = Math.floor((bucket * remaining.length) / buckets)
    const end = Math.floor(((bucket + 1) * remaining.length) / buckets)
    if (start === end) continue
    let bucketLow = start
    let bucketHigh = start
    for (let i = start + 1; i < end; i++) {
      if (data[remaining[i]].value < data[remaining[bucketLow]].value) bucketLow = i
      if (data[remaining[i]].value > data[remaining[bucketHigh]].value) bucketHigh = i
    }
    forced.add(remaining[bucketLow])
    forced.add(remaining[bucketHigh])
  }
  return [...forced].sort((a, b) => a - b).map((index) => data[index])
}

/** Rough advance width in pixels; a Worker has no font metrics to consult. */
function measureText(text: string, fontSize: number): number {
  let width = 0
  for (const character of text) {
    const code = character.codePointAt(0)!
    if (code === 32) width += fontSize * 0.32
    else if (code > 0xff) width += fontSize
    else width += fontSize * 0.6
  }
  return width
}

/** Truncate with an ellipsis until the text fits the given width. */
function fitText(text: string, width: number, fontSize: number): string {
  if (measureText(text, fontSize) <= width) return text
  let fitted = ''
  for (const character of text) {
    if (measureText(`${fitted}${character}…`, fontSize) > width) break
    fitted += character
  }
  return `${fitted}…`
}

/**
 * Lay legend entries into rows that fit the plot width.
 *
 * Each label ends with its axis (L for downloads, R for the right-hand metrics)
 * and the latest value, which is why a metric without data shows an em dash.
 */
type LegendItem = { metric: Metric; label: string; width: number }

function legendRows(metrics: Metric[], width: number, lang: 'en' | 'zh', latest: Map<Metric, Datum | undefined>): LegendItem[][] {
  const items = metrics.map((metric) => {
    const value = latest.get(metric)
    const axis = metric === 'downloads' ? (lang === 'zh' ? '左轴' : 'L') : lang === 'zh' ? '右轴' : 'R'
    const label = `${LABELS[metric][lang]} (${axis}) ${value ? formatValue(value.value) : '—'}`
    return { metric, label, width: measureText(label, 10) }
  })
  const rows: LegendItem[][] = [[]]
  let used = 0
  for (const item of items) {
    const itemWidth = LEGEND_TEXT_OFFSET + item.width + LEGEND_ITEM_GAP
    if (rows[rows.length - 1].length && used + itemWidth > width) {
      rows.push([])
      used = 0
    }
    rows[rows.length - 1].push(item)
    used += itemWidth
  }
  return rows
}

/** Wrap on character width units, counting CJK characters as two. */
function wrapText(text: string, maxUnits: number): string[] {
  const lines: string[] = []
  for (const sourceLine of text.split(/\r?\n/)) {
    let line = ''
    let units = 0
    for (const character of sourceLine) {
      const width = character.codePointAt(0)! > 0xff ? 2 : 1
      if (line && units + width > maxUnits) {
        lines.push(line)
        line = ''
        units = 0
      }
      line += character
      units += width
    }
    lines.push(line)
  }
  return lines
}

/** systemLanguage list for the Chinese branch of the <switch> element. */
const CHINESE_LANGUAGES = 'zh-CN,zh-SG,zh-TW,zh-HK,zh-MO,zh-Hans,zh-Hant,zh'

/** Expected failures render as SVG with HTTP 200 so a README never shows a broken image. */
function errorBody(message: string, hint: string, dynamic = false, squareCard = false): string {
  const lines = wrapText(hint, 96)
  const fontSize = Math.max(9, Math.min(13, 142 / Math.max(1, lines.length) - 3))
  const lineHeight = fontSize + 6
  const card = squareCard
    ? `<rect width="100%" height="100%" fill="${PALETTE.light.background}"/><rect x="0.5" y="0.5" width="799" height="219" fill="none" stroke="${PALETTE.light.border}" stroke-width="1"/>`
    : `<rect x="0.5" y="0.5" width="799" height="219" rx="6" ${
        dynamic
          ? `class="chart-card" fill="${PALETTE.light.background}" stroke="${PALETTE.light.border}"`
          : `fill="${PALETTE.light.background}" stroke="${PALETTE.light.border}"`
      } stroke-width="1"/>`
  const titlePaint = dynamic ? `class="chart-title" fill="${PALETTE.light.title}"` : `fill="${PALETTE.light.title}"`
  const hintPaint = dynamic ? `class="chart-foreground" fill="${PALETTE.light.foreground}"` : `fill="${PALETTE.light.foreground}"`
  const badgePaint = dynamic ? `class="chart-error-badge" fill="${ERROR_ACCENT.light.badge}"` : `fill="${ERROR_ACCENT.light.badge}"`
  const iconPaint = dynamic ? `class="chart-error-icon" fill="${ERROR_ACCENT.light.icon}"` : `fill="${ERROR_ACCENT.light.icon}"`
  const hintSvg = lines
    .map((line, index) => `<text x="32" y="${num(79 + index * lineHeight)}" ${hintPaint} font-size="${num(fontSize)}">${escapeXml(line)}</text>`)
    .join('')
  return `${card}<circle cx="38" cy="36" r="11" ${badgePaint}/><text x="38" y="40.5" text-anchor="middle" ${iconPaint} font-size="13" font-weight="700">!</text><text x="58" y="41" ${titlePaint} font-size="16" font-weight="600">${escapeXml(fitText(message, 710, 16))}</text>${hintSvg}`
}

/** Single-language error document. */
export function renderErrorChart(message: string, hint: string, kind = 'error', lang: ResolvedLanguage = 'en', squareCard = false): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="220" viewBox="0 0 800 220" role="img" aria-labelledby="error-title error-hint" data-kind="${escapeXml(kind)}" data-lang="${lang}" font-family="${FONT}"><title id="error-title">${escapeXml(message)}</title><desc id="error-hint">${escapeXml(hint)}</desc>${errorBody(message, hint, false, squareCard)}</svg>`
}

/** Bilingual error document; the reader's language and colour scheme select the presentation. */
export function renderAutoErrorChart(enMessage: string, enHint: string, zhMessage: string, zhHint: string, kind = 'error'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="220" viewBox="0 0 800 220" role="img" aria-labelledby="error-title error-hint" data-kind="${escapeXml(kind)}" data-lang="auto" font-family="${FONT}"><title id="error-title">${escapeXml(enMessage)} / ${escapeXml(zhMessage)}</title><desc id="error-hint">${escapeXml(enHint)} / ${escapeXml(zhHint)}</desc>${ERROR_AUTO_STYLE}<switch><g systemLanguage="${CHINESE_LANGUAGES}" lang="zh-CN">${errorBody(zhMessage, zhHint, true)}</g><g lang="en">${errorBody(enMessage, enHint, true)}</g></switch></svg>`
}

/**
 * Entry point for chart rendering.
 *
 * A fixed language renders one body and returns it directly. `lang=auto` renders
 * both bodies and wraps them in a <switch>: the reader's browser picks a branch,
 * so a single cached document serves both Chinese and English.
 */
export function renderChart(points: ChartPoint[], options: ChartOptions): string {
  if (options.lang !== 'auto') return renderChartDocument(points, options, options.lang)
  const width = Math.max(1, Number.isFinite(options.width) ? options.width : 800)
  const height = Math.max(1, Number.isFinite(options.height) ? options.height : 400)
  const zh = renderChartDocument(points, options, 'zh', true)
  const en = renderChartDocument(points, options, 'en', true)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="0 0 ${num(width)} ${num(height)}" role="img" aria-labelledby="chart-title chart-desc" data-lang="auto" font-family="${FONT}"><title id="chart-title">${escapeXml(options.repo)}</title><desc id="chart-desc">Repository metrics over time / 仓库指标时间折线图</desc>${followsReader(options.theme) ? AUTO_STYLE : ''}<switch><g systemLanguage="${CHINESE_LANGUAGES}" lang="zh-CN">${zh}</g><g lang="en">${en}</g></switch></svg>`
}

/**
 * Build one language variant of the chart body.
 *
 * bodyOnly is set when the caller wraps the result in a <switch>; the outer <svg>,
 * <title> and <desc> are then emitted by the caller. The layout is derived from the
 * requested size: insets for axis labels, the title and the legend rows leave the
 * remaining space to the plot area.
 */
function renderChartDocument(points: ChartPoint[], options: ChartOptions, lang: ResolvedLanguage, bodyOnly = false): string {
  const width = Math.max(1, Number.isFinite(options.width) ? options.width : 800)
  const height = Math.max(1, Number.isFinite(options.height) ? options.height : 400)
  const metrics = [...new Set(options.metrics)].filter((metric): metric is Metric => METRICS.has(metric))
  /**
   * Rating and ratings share the right axis, so the count line is dotted to stay
   * readable where the two coincide.
   */
  const dashRatings = metrics.includes('rating') && metrics.includes('ratings')
  /** Upstream short keys used in the history payload. */
  const field: Record<Metric, keyof ChartPoint> = { downloads: 'd', rating: 'a', ratings: 'c' }
  /** Split each metric at gaps so missing samples are never interpolated. */
  const series = new Map<Metric, Segment[]>()
  for (const metric of metrics) {
    const data = points
      .flatMap((point, index) => {
        const value = point[field[metric]]
        return Number.isFinite(point.t) && Number.isFinite(value) ? [{ t: point.t, value: value as number, index }] : []
      })
      .filter((point) => point.value >= 0 && (metric !== 'rating' || point.value <= 5))
      .sort((a, b) => a.t - b.t)
    const segments: Segment[] = []
    for (const point of data) {
      const previous = segments.at(-1)?.points.at(-1)
      if (!previous || point.index !== previous.index + 1) segments.push({ start: point.index, points: [] })
      segments.at(-1)!.points.push(point)
    }
    for (const segment of segments) segment.points = sample(segment.points)
    series.set(metric, segments)
  }
  /** The x domain spans the whole history so every series shares one time axis. */
  const all = [...series.values()].flat().flatMap((segment) => segment.points)
  const times = points
    .filter((point) => Number.isFinite(point.t))
    .map((point) => point.t)
    .sort((a, b) => a - b)
  const minTime = times[0]
  const maxTime = times[times.length - 1]
  const hasTime = times.length > 0

  /** Plot insets: GitHub/SiYuan card padding plus room for axes, title and legend. */
  const compact = width < 440 || height < 240
  const padX = compact ? 14 : 20
  const padBottom = compact ? 8 : 12
  const left = metrics.includes('downloads') ? Math.max(padX + 26, Math.min(62, width * 0.18)) : padX
  const right = metrics.some((metric) => metric !== 'downloads') ? Math.max(padX + 28, Math.min(68, width * 0.2)) : padX
  const titleSpace = options.title ? (compact ? 42 : 48) : compact ? 14 : 18
  const footerWidth = Math.max(1, width - padX * 2)
  const legend = options.legend
    ? legendRows(metrics, footerWidth, lang, new Map(metrics.map((metric) => [metric, series.get(metric)?.at(-1)?.points.at(-1)])))
    : []
  /**
   * The last-updated line reports the upstream data's newest observation, not
   * the newest rendered point and not the render time. It shares the last
   * legend row, right-aligned, when that row leaves room for it; otherwise it
   * drops below the legend and the bottom inset grows by one row so the plot,
   * axis labels and legend all shift up instead of colliding.
   */
  const lastUpdated = Number.isFinite(options.lastUpdated) ? options.lastUpdated! : maxTime
  const showUpdated = options.updated !== false && Number.isFinite(lastUpdated)
  const updatedText = showUpdated ? (lang === 'zh' ? `最后更新：${dateTime(lastUpdated!)}` : `Last updated: ${dateTime(lastUpdated!)}`) : ''
  const lastLegendRow = legend.at(-1) ?? []
  const lastLegendWidth =
    lastLegendRow.reduce((sum, item) => sum + LEGEND_TEXT_OFFSET + item.width, 0) + Math.max(0, lastLegendRow.length - 1) * LEGEND_ITEM_GAP
  const updatedBelow = showUpdated && (!legend.length || lastLegendWidth + UPDATED_GAP + measureText(updatedText, UPDATED_FONT_SIZE) > footerWidth)
  const bottom =
    (compact ? 26 : 28) +
    padBottom +
    (legend.length ? (compact ? 12 : 14) + (legend.length - 1) * LEGEND_ROW_HEIGHT : 0) +
    (updatedBelow ? UPDATED_ROW_HEIGHT : 0)
  const plotWidth = Math.max(1, width - left - right)
  const plotHeight = Math.max(1, height - titleSpace - bottom)
  const baselineY = titleSpace + plotHeight
  const x = (t: number): number => (hasTime && maxTime !== minTime ? left + ((t - minTime) / (maxTime - minTime)) * plotWidth : left + plotWidth / 2)

  /** Rating is fixed at 1-5; downloads and counts scale to their own maximum. */
  const countScale = (metric: Metric): Scale => scaleCounts((series.get(metric) ?? []).flatMap((segment) => segment.points).map((point) => point.value))
  const scales: Partial<Record<Metric, Scale>> = {
    downloads: countScale('downloads'),
    rating: { min: 1, max: 5, ticks: [1, 2, 3, 4, 5] },
    ratings: countScale('ratings'),
  }
  /** Map a value into the plot area using that metric's own scale. */
  const y = (metric: Metric, value: number): number => {
    const scale = scales[metric]!
    return titleSpace + ((scale.max - value) / (scale.max - scale.min)) * plotHeight
  }
  const transparent = isTransparent(options)
  const dynamic = followsReader(options.theme)
  const palette = options.theme === 'dark' ? PALETTE.dark : PALETTE.light
  /**
   * Emit a palette value. A fixed theme needs a plain attribute; a document that
   * follows the reader adds the class for the CSS custom property but keeps the
   * inline light value as a fallback for renderers that do not support variables.
   */
  const paint = (name: PaletteKey, kind: 'fill' | 'stroke', cls = `chart-${name}`): string =>
    dynamic ? `class="${cls}" ${kind}="${PALETTE.light[name]}"` : `${kind}="${palette[name]}"`
  const paintMetric = (metric: Metric, kind: 'fill' | 'stroke'): string => paint(metric, kind, `chart-${kind === 'stroke' ? 'line' : 'fill'}-${metric}`)
  const svg: string[] = bodyOnly
    ? []
    : [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="0 0 ${num(width)} ${num(height)}" role="img" aria-labelledby="chart-title chart-desc" data-lang="${lang}" font-family="${FONT}">`,
        `<title id="chart-title">${escapeXml(options.repo)}</title>`,
        `<desc id="chart-desc">${escapeXml(lang === 'zh' ? '仓库指标时间折线图' : 'Repository metrics over time')}</desc>`,
        ...(dynamic ? [AUTO_STYLE] : []),
      ]
  // A transparent chart skips the background card entirely: the plot, grid and
  // labels paint directly onto whatever the reader places the image over. A
  // rasterised card is square so that no pixel of the PNG stays see-through,
  // while SVG cards carry GitHub/SiYuan's 6px radius and subtle 1px border.
  if (!transparent) {
    if (options.squareCard) {
      svg.push(`<rect width="100%" height="100%" ${paint('background', 'fill')}/>`)
      svg.push(
        `<rect x="0.5" y="0.5" width="${num(Math.max(0, width - 1))}" height="${num(Math.max(0, height - 1))}" fill="none" ${paint('border', 'stroke')} stroke-width="1"/>`,
      )
    } else if (dynamic) {
      svg.push(
        `<rect x="0.5" y="0.5" width="${num(Math.max(0, width - 1))}" height="${num(Math.max(0, height - 1))}" rx="6" class="chart-card" fill="${PALETTE.light.background}" stroke="${PALETTE.light.border}" stroke-width="1"/>`,
      )
    } else {
      svg.push(
        `<rect x="0.5" y="0.5" width="${num(Math.max(0, width - 1))}" height="${num(Math.max(0, height - 1))}" rx="6" fill="${palette.background}" stroke="${palette.border}" stroke-width="1"/>`,
      )
    }
  }

  if (options.title) {
    const titleSize = compact ? 13 : 14
    const title = fitText(options.repo, footerWidth, titleSize)
    svg.push(
      `<text x="${num(padX)}" y="${compact ? 24 : 28}" ${paint('title', 'fill')} font-size="${titleSize}" font-weight="600" letter-spacing="-0.01em">${escapeXml(title)}</text>`,
    )
  }

  const gridMetric = metrics.includes('downloads') ? 'downloads' : metrics[0]
  if (gridMetric) {
    for (const tick of scales[gridMetric]!.ticks) {
      const yy = y(gridMetric, tick)
      if (options.grid && Math.abs(yy - baselineY) >= 0.5) {
        svg.push(
          `<line data-grid="true" x1="${num(left)}" y1="${num(yy)}" x2="${num(width - right)}" y2="${num(yy)}" ${paint('grid', 'stroke')} stroke-width="1" stroke-dasharray="3 3"/>`,
        )
      }
    }
  }

  if (metrics.includes('downloads')) {
    for (const tick of scales.downloads!.ticks) {
      svg.push(
        `<text x="${num(left - 8)}" y="${num(y('downloads', tick) + 3.5)}" text-anchor="end" ${paint('foreground', 'fill')} font-size="10">${formatValue(tick)}</text>`,
      )
    }
  }
  const rightMetrics = metrics.filter((metric) => metric !== 'downloads')
  if (rightMetrics.length) {
    const railMetric = rightMetrics.includes('rating') ? 'rating' : 'ratings'
    for (const tick of scales[railMetric]!.ticks) {
      const paired =
        rightMetrics.length === 2
          ? scales.ratings!.ticks.reduce((closest, value) =>
              Math.abs(y('ratings', value) - y('rating', tick)) < Math.abs(y('ratings', closest) - y('rating', tick)) ? value : closest,
            )
          : undefined
      const label = railMetric === 'rating' ? `${formatValue(tick)}${paired === undefined ? '' : ` / ${formatValue(paired)}`}` : formatValue(tick)
      svg.push(`<text x="${num(width - right + 8)}" y="${num(y(railMetric, tick) + 3.5)}" ${paint('foreground', 'fill')} font-size="10">${label}</text>`)
    }
  }

  svg.push(`<line x1="${num(left)}" y1="${num(baselineY)}" x2="${num(width - right)}" y2="${num(baselineY)}" ${paint('axis', 'stroke')} stroke-width="1"/>`)
  if (hasTime) {
    const tickCount = maxTime === minTime ? 1 : Math.max(2, Math.min(width >= 640 ? 6 : width >= 440 ? 5 : 4, Math.floor(plotWidth / 88) + 1))
    const labels = new Set<string>()
    for (let i = 0; i < tickCount; i++) {
      const timestamp = minTime + ((maxTime - minTime) * i) / Math.max(1, tickCount - 1)
      const label = date(timestamp)
      if (labels.has(label)) continue
      labels.add(label)
      const anchor = i === 0 ? 'start' : i === tickCount - 1 ? 'end' : 'middle'
      const xx = i === 0 ? left : i === tickCount - 1 ? width - right : x(timestamp)
      svg.push(`<line x1="${num(xx)}" y1="${num(baselineY)}" x2="${num(xx)}" y2="${num(baselineY + 3.5)}" ${paint('axis', 'stroke')} stroke-width="1"/>`)
      svg.push(
        `<text x="${num(xx)}" y="${num(baselineY + (compact ? 16 : 18))}" text-anchor="${anchor}" ${paint('foreground', 'fill')} font-size="10">${label}</text>`,
      )
    }
  }

  /**
   * Underlay pass: area fills and halos for every series, before any line.
   *
   * Drawing all halos first is what makes the halo anti-occlusion rather than
   * destructive: a later metric's halo cannot paint over an earlier metric's
   * line, because no line exists yet at this point in the document. A
   * transparent chart has no background colour to halo with, so it skips them,
   * and the dotted ratings line gets none either: those dots must read as plain
   * solid marks rather than sit on a background-coloured band.
   */
  for (const metric of metrics) {
    const halo = !transparent && !(dashRatings && metric === 'ratings')
    for (const { points: segment } of series.get(metric)!) {
      if (segment.length <= 1) continue
      const coordinates = segment.map((point) => `${num(x(point.t))},${num(y(metric, point.value))}`).join(' ')
      if (metric === 'downloads' && options.area) {
        const baseline = num(y(metric, 0))
        svg.push(
          `<path d="M ${coordinates.replaceAll(' ', ' L ')} L ${num(x(segment[segment.length - 1].t))},${baseline} L ${num(x(segment[0].t))},${baseline} Z" ${paintMetric(metric, 'fill')} opacity="0.1"/>`,
        )
      }
      if (halo) {
        svg.push(
          `<polyline data-halo="${metric}" points="${coordinates}" fill="none" ${paint('background', 'stroke', 'chart-ring')} stroke-width="${HALO_STROKE_WIDTH}" stroke-linejoin="round" stroke-linecap="round"/>`,
        )
      }
    }
  }

  for (const metric of metrics) {
    const segments = series.get(metric)!
    for (const { points: segment, start } of segments) {
      const coordinates = segment.map((point) => `${num(x(point.t))},${num(y(metric, point.value))}`).join(' ')
      if (segment.length === 1) {
        const point = segment[0]
        svg.push(`<circle cx="${num(x(point.t))}" cy="${num(y(metric, point.value))}" r="2.5" ${paintMetric(metric, 'fill')}/>`)
      } else if (segment.length > 1) {
        // Round caps are the style here, not a hazard: the near-zero dash turns
        // each dash into a neat dot, and the solid lines use round caps as before.
        const dotted = dashRatings && metric === 'ratings'
        svg.push(
          `<polyline data-metric="${metric}" data-start="${start}" points="${coordinates}" fill="none" ${paintMetric(metric, 'stroke')} stroke-width="2"${dotted ? ` stroke-dasharray="${RATINGS_DASHARRAY}"` : ''} stroke-linejoin="round" stroke-linecap="round"/>`,
        )
      }
    }
    const last = segments.at(-1)?.points.at(-1)
    // The endpoint ring is stroked in the background colour to lift the dot off
    // the line; a transparent chart has no background, so it omits the ring.
    if (last) {
      const endpointPaint = transparent
        ? paintMetric(metric, 'fill')
        : dynamic
          ? `class="chart-fill-${metric} chart-ring" fill="${PALETTE.light[metric]}" stroke="${PALETTE.light.background}" stroke-width="1.75"`
          : `fill="${palette[metric]}" stroke="${palette.background}" stroke-width="1.75"`
      svg.push(`<circle data-endpoint="${metric}" cx="${num(x(last.t))}" cy="${num(y(metric, last.value))}" r="3.5" ${endpointPaint}/>`)
    }
  }

  if (!all.length) {
    const message = lang === 'zh' ? '暂无所选指标数据' : 'No data for the selected metrics'
    svg.push(
      `<text x="${num(left + plotWidth / 2)}" y="${num(titleSpace + plotHeight / 2)}" text-anchor="middle" ${paint('foreground', 'fill')} font-size="12">${message}</text>`,
    )
  }
  for (let row = 0; row < legend.length; row++) {
    let xx = padX
    const yy = height - padBottom - (updatedBelow ? UPDATED_ROW_HEIGHT : 0) - (legend.length - row - 1) * LEGEND_ROW_HEIGHT
    for (const { metric, label, width: labelWidth } of legend[row]) {
      const textX = xx + LEGEND_TEXT_OFFSET
      const available = Math.max(1, width - padX - textX - 2)
      const dotted = dashRatings && metric === 'ratings'
      svg.push(
        `<line data-legend="${metric}" x1="${num(xx)}" y1="${num(yy - 3.5)}" x2="${num(xx + LEGEND_LINE_WIDTH)}" y2="${num(yy - 3.5)}" ${paintMetric(metric, 'stroke')} stroke-width="${dotted ? '2' : '2.5'}"${dotted ? ` stroke-dasharray="${RATINGS_DASHARRAY}"` : ''} stroke-linecap="round"/>`,
      )
      svg.push(`<text x="${num(textX)}" y="${num(yy)}" ${paint('foreground', 'fill')} font-size="10">${escapeXml(fitText(label, available, 10))}</text>`)
      xx += LEGEND_TEXT_OFFSET + labelWidth + LEGEND_ITEM_GAP
    }
  }
  if (showUpdated) {
    // Bottom-right, sharing the last legend row when it fits and sitting on its
    // own row below the legend otherwise. The muted palette colour keeps it in
    // the same visual family as the axis labels.
    svg.push(
      `<text data-updated="true" x="${num(width - padX)}" y="${num(height - padBottom)}" text-anchor="end" ${paint('muted', 'fill')} font-size="${UPDATED_FONT_SIZE}">${escapeXml(updatedText)}</text>`,
    )
  }
  if (!bodyOnly) svg.push('</svg>')
  return svg.join('')
}
