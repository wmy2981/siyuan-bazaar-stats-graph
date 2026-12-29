/** Query-string validation and history slicing. */
import { describe, expect, it } from 'vitest'
import { parseChartDataOptions, parseDeveloperDataOptions, parseDeveloperOptions, parseOptions, sliceHistory, sliceHistoryWithBaseline } from '../src/options'

const url = (query = '') => new URL(`https://charts.example/api/chart/owner/repo?${query}`)

describe('chart parameters', () => {
  it('has safe defaults and supports all metrics', () => {
    expect(parseOptions(url())).toMatchObject({ width: 800, height: 400, metrics: ['downloads'], theme: 'auto', lang: 'auto', repo: 'owner/repo' })
    expect(parseOptions(url('metrics=downloads,rating,ratings&theme=dark&area=true')).metrics).toHaveLength(3)
    expect(parseOptions(url('lang=auto')).lang).toBe('auto')
    expect(parseOptions(url('lang=zh')).lang).toBe('zh')
    expect(parseOptions(url('lang=en')).lang).toBe('en')
    expect(parseOptions(url()).updated).toBe(true)
    expect(parseOptions(url('updated=false')).updated).toBe(false)
    expect(parseOptions(url('updated=true')).updated).toBe(true)
  })
  it.each([
    'metrics=nope',
    'theme=blue',
    'lang=fr',
    'width=319',
    'height=1001',
    'range=7d',
    'start=2026-02-30',
    'start=2026-10-02&end=2026-10-01',
    'foo=bar',
    'area=yes',
  ])('rejects invalid input: %s', (query) => {
    expect(() => parseOptions(url(query))).toThrow()
  })
  it('accepts explicit dates and deduplicates metrics', () => {
    const parsed = parseOptions(url('metrics=rating,rating&start=2026-08-01&end=2026-08-02'))
    expect(parsed.metrics).toEqual(['rating'])
    expect(parsed.start).toBe(Date.UTC(2026, 7, 1) / 1000)
  })
  it('accepts a one-sided date range', () => {
    // start only: the upper bound stays open (newest observation).
    const fromStart = parseOptions(url('start=2026-08-01'))
    expect(fromStart.start).toBe(Date.UTC(2026, 7, 1) / 1000)
    expect(fromStart.end).toBeUndefined()
    // end only: the lower bound stays open (first observation), end covers the day.
    const toEnd = parseOptions(url('end=2026-08-02'))
    expect(toEnd.start).toBeUndefined()
    expect(toEnd.end).toBe(Date.UTC(2026, 7, 2) / 1000 + 86399)
    // Both bounds remain independent when both are supplied.
    expect(parseOptions(url('start=2026-08-01&end=2026-08-02')).start).toBe(Date.UTC(2026, 7, 1) / 1000)
  })
  it('treats the epoch date as a real boundary', () => {
    // 1970-01-01 parses to second 0, which must not read as "no start given".
    const parsed = parseOptions(url('start=1970-01-01'))
    expect(parsed.start).toBe(0)
    // A date bound still conflicts with a fixed window, and reversals are still caught.
    expect(() => parseOptions(url('start=1970-01-01&range=30d'))).toThrow()
    expect(() => parseOptions(url('start=1970-01-02&end=1970-01-01'))).toThrow()
  })
  it('fixes the PNG theme instead of resolving auto', () => {
    const png = (query = '') => new URL(`https://charts.example/api/png/chart/owner/repo?${query}`)
    // A raster is frozen at render time, so it defaults to light and must name a theme.
    expect(parseOptions(png(), true).theme).toBe('light')
    expect(parseOptions(png('theme=dark'), true).theme).toBe('dark')
    expect(parseOptions(png('theme=transparent'), true).theme).toBe('transparent')
    expect(() => parseOptions(png('theme=auto'), true)).toThrow()
    expect(() => parseOptions(png('theme=blue'), true)).toThrow()
    // The SVG route still defaults to auto and accepts transparent.
    expect(parseOptions(url('theme=transparent')).theme).toBe('transparent')
  })
})

describe('history slicing', () => {
  const history = [
    { t: 10, d: 1 },
    { t: 20, d: 3 },
    { t: 30, d: 8 },
  ]
  it('carries the last known value to the start boundary', () => {
    expect(sliceHistory(history, 25, 35)).toEqual([
      { t: 25, d: 3 },
      { t: 30, d: 8 },
    ])
  })
  it('does not fabricate a baseline before the first point', () => {
    expect(sliceHistory(history, 1, 15)).toEqual([{ t: 10, d: 1 }])
  })
  it('keeps one observation when the window starts on a data point', () => {
    // The boundary point keeps its own value rather than gaining a baseline copy.
    expect(sliceHistory(history, 20, 35)).toEqual([
      { t: 20, d: 3 },
      { t: 30, d: 8 },
    ])
  })
  it('slices open-ended ranges on either side', () => {
    // start only: keep everything from the boundary, carrying the last value.
    expect(sliceHistory(history, 15, undefined)).toEqual([
      { t: 15, d: 1 },
      { t: 20, d: 3 },
      { t: 30, d: 8 },
    ])
    // end only: keep everything up to the boundary, with no synthetic baseline.
    expect(sliceHistory(history, undefined, 25)).toEqual([
      { t: 10, d: 1 },
      { t: 20, d: 3 },
    ])
  })
})

describe('developer card parameters', () => {
  const devUrl = (query = '') => new URL(`https://charts.example/api/developer/wmy2981${query ? `?${query}` : ''}`)
  const devPngUrl = (query = '') => new URL(`https://charts.example/api/png/developer/wmy2981${query ? `?${query}` : ''}`)

  it('applies safe defaults and parses all supported options', () => {
    expect(parseDeveloperOptions(devUrl())).toEqual({
      owner: 'wmy2981',
      layout: 'full',
      types: undefined,
      limit: 5,
      hide: [],
      name: undefined,
      icons: false,
      theme: 'auto',
      lang: 'auto',
      width: 540,
      height: undefined,
      title: true,
      updated: true,
    })
    expect(
      parseDeveloperOptions(
        devUrl(
          'layout=compact&type=themes,plugins,plugins&limit=3&hide=delta,avatar,rating&name=Custom%20Dev&icons=true&theme=dark&lang=zh&width=600&height=240&title=false&updated=false',
        ),
      ),
    ).toEqual({
      owner: 'wmy2981',
      layout: 'compact',
      types: ['plugins', 'themes'],
      limit: 3,
      hide: ['avatar', 'rating', 'delta'],
      name: 'Custom Dev',
      icons: true,
      theme: 'dark',
      lang: 'zh',
      width: 600,
      height: 240,
      title: false,
      updated: false,
    })
  })

  it('enforces PNG theme defaults and rejects theme=auto', () => {
    expect(parseDeveloperOptions(devPngUrl(), true).theme).toBe('light')
    expect(parseDeveloperOptions(devPngUrl('theme=transparent'), true).theme).toBe('transparent')
    expect(() => parseDeveloperOptions(devPngUrl('theme=auto'), true)).toThrow()
  })

  it.each([
    'foo=bar',
    'layout=wide',
    'type=unknown',
    'limit=0',
    'limit=11',
    'limit=abc',
    'hide=unknown',
    'name=%20%20',
    `name=${'a'.repeat(61)}`,
    'theme=blue',
    'lang=fr',
    'width=319',
    'height=139',
    'height=1001',
    'title=yes',
    'icons=yes',
    'updated=1',
    'layout=full&layout=compact',
  ])('rejects invalid developer query: %s', (query) => {
    expect(() => parseDeveloperOptions(devUrl(query))).toThrow()
  })
})

describe('structured data parameters', () => {
  const chartDataUrl = (query = '') => new URL(`https://charts.example/api/data/chart/wmy2981/ai-title-siyuan${query ? `?${query}` : ''}`)
  const devDataUrl = (query = '') => new URL(`https://charts.example/api/data/developer/wmy2981${query ? `?${query}` : ''}`)

  it('defaults chart data requests to all three metrics and range=all', () => {
    expect(parseChartDataOptions(chartDataUrl())).toEqual({
      owner: 'wmy2981',
      repo: 'ai-title-siyuan',
      fullRepo: 'wmy2981/ai-title-siyuan',
      metrics: ['downloads', 'rating', 'ratings'],
      range: 'all',
      start: undefined,
      end: undefined,
      lang: 'auto',
    })
    expect(parseChartDataOptions(chartDataUrl('metrics=downloads,rating&start=2026-08-01&end=2026-09-01&lang=zh'))).toEqual({
      owner: 'wmy2981',
      repo: 'ai-title-siyuan',
      fullRepo: 'wmy2981/ai-title-siyuan',
      metrics: ['downloads', 'rating'],
      range: 'custom',
      start: Date.UTC(2026, 7, 1) / 1000,
      end: Date.UTC(2026, 8, 1) / 1000 + 86399,
      lang: 'zh',
    })
  })

  it.each([
    'theme=dark',
    'width=800',
    'metrics=nope',
    'range=7d',
    'range=30d&start=2026-08-01',
    'start=2026-10-02&end=2026-10-01',
    'lang=fr',
    'lang=en&lang=zh',
  ])('rejects invalid chart data query: %s', (query) => {
    expect(() => parseChartDataOptions(chartDataUrl(query))).toThrow()
  })

  it('parses developer data defaults, sort, type filter and optional limit', () => {
    expect(parseDeveloperDataOptions(devDataUrl())).toEqual({
      owner: 'wmy2981',
      types: undefined,
      sort: 'downloads',
      limit: undefined,
      lang: 'auto',
    })
    expect(parseDeveloperDataOptions(devDataUrl('type=themes,plugins&sort=delta24h&limit=25&lang=zh'))).toEqual({
      owner: 'wmy2981',
      types: ['plugins', 'themes'],
      sort: 'delta24h',
      limit: 25,
      lang: 'zh',
    })
  })

  it.each(['layout=compact', 'theme=dark', 'sort=stars', 'type=bad', 'limit=0', 'limit=101', 'limit=abc', 'lang=fr', 'sort=name&sort=rating'])(
    'rejects invalid developer data query: %s',
    (query) => {
      expect(() => parseDeveloperDataOptions(devDataUrl(query))).toThrow()
    },
  )

  it('tags synthetic carried-forward baselines in sliceHistoryWithBaseline()', () => {
    const history = [
      { t: 10, d: 1 },
      { t: 20, d: 3 },
      { t: 30, d: 8 },
    ]
    expect(sliceHistoryWithBaseline(history, 25, 35)).toEqual({
      hasBoundaryBaseline: true,
      points: [
        { t: 25, d: 3, synthetic: true },
        { t: 30, d: 8, synthetic: false },
      ],
    })
    expect(sliceHistoryWithBaseline(history, 20, 35)).toEqual({
      hasBoundaryBaseline: false,
      points: [
        { t: 20, d: 3, synthetic: false },
        { t: 30, d: 8, synthetic: false },
      ],
    })
  })
})

describe('canonical cache URLs', () => {
  it('normalizes casing, trailing slashes, parameter ordering, and redundant defaults', async () => {
    const { canonicalChartUrl, canonicalDeveloperUrl, canonicalChartDataUrl, canonicalDeveloperDataUrl } = await import('../src/options')
    const urlA = new URL('https://charts.test/api/chart/Owner/Repo/?theme=dark&range=30d&width=800&metrics=downloads&title=true')
    const urlB = new URL('https://charts.test/api/chart/owner/repo?range=30d&theme=dark')
    expect(canonicalChartUrl('https://charts.test', false, 'Owner', 'Repo', parseOptions(urlA), urlA)).toBe(
      canonicalChartUrl('https://charts.test', false, 'owner', 'repo', parseOptions(urlB), urlB),
    )
    expect(canonicalChartUrl('https://charts.test', false, 'Owner', 'Repo', parseOptions(urlA), urlA)).toBe(
      'https://charts.test/api/chart/owner/repo?range=30d&theme=dark',
    )

    const devA = new URL('https://charts.test/api/developer/Owner/?type=themes,plugins&limit=5&layout=full&theme=auto')
    const devB = new URL('https://charts.test/api/developer/owner?type=plugins,themes')
    expect(canonicalDeveloperUrl('https://charts.test', false, 'Owner', parseDeveloperOptions(devA))).toBe(
      canonicalDeveloperUrl('https://charts.test', false, 'owner', parseDeveloperOptions(devB)),
    )

    const dataA = new URL('https://charts.test/api/data/chart/Owner/Repo/?lang=auto&metrics=downloads,rating,ratings&range=all')
    expect(canonicalChartDataUrl('https://charts.test', 'Owner', 'Repo', parseChartDataOptions(dataA), dataA)).toBe(
      'https://charts.test/api/data/chart/owner/repo',
    )

    const devDataA = new URL('https://charts.test/api/data/developer/Owner/?sort=downloads&lang=auto&type=themes,plugins')
    expect(canonicalDeveloperDataUrl('https://charts.test', 'Owner', parseDeveloperDataOptions(devDataA))).toBe(
      'https://charts.test/api/data/developer/owner?type=plugins%2Cthemes',
    )
  })
})
