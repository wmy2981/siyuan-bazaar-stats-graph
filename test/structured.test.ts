/** Structured JSON data builders: chart analytics, developer aggregation and REST error payloads. */
import { describe, expect, it } from 'vitest'
import { ChartError, type DeveloperData, type PackageData } from '../src/data'
import { buildChartData, buildDeveloperData, buildErrorData, errorHttpStatus, isUpstreamError } from '../src/structured'

const samplePackage: PackageData = {
  name: 'ai-title-siyuan',
  displayName: 'AI 标题',
  description: '自动生成文档标题',
  type: 'plugins',
  repo: 'wmy2981/ai-title-siyuan',
  author: 'wmy2981',
  iconURL: 'https://oss.b3logfile.com/package/wmy2981/ai-title-siyuan@abc1234/icon.png',
  updatedAt: 1790200000_000,
  current: {
    downloads: 150,
    downloadDelta24h: 12,
    rating: { average: 4.5, count: 4, distribution: [0, 0, 0, 2, 2] },
    ratingCountDelta24h: 1,
  },
  sparklineDownloads: [100, 120, 150],
  sparklineAverage: [4.0, 4.5],
  history: [
    { t: Date.UTC(2026, 7, 20), d: 100 },
    { t: Date.UTC(2026, 8, 1), d: 120, a: 4, c: 2, x: [0, 0, 0, 2, 0] },
    { t: Date.UTC(2026, 8, 11), d: 150, a: 4.5, c: 4, x: [0, 0, 0, 2, 2] },
  ],
  source: 'detail',
  stale: false,
  upstreamSchema: 1,
  summaryMeta: {
    publishedAt: Date.UTC(2026, 8, 11, 12, 0, 0),
    updatedAt: Date.UTC(2026, 8, 11, 12, 5, 0),
    generation: 'gen-42',
  },
}

describe('structured chart data', () => {
  it('builds full metadata, series with five-star distributions and range analytics', () => {
    const result = buildChartData(
      samplePackage,
      {
        owner: 'wmy2981',
        repo: 'ai-title-siyuan',
        fullRepo: 'wmy2981/ai-title-siyuan',
        metrics: ['downloads', 'rating', 'ratings'],
        range: 'all',
        lang: 'auto',
      },
      'https://charts.test',
      'https://charts.test/api/data/chart/wmy2981/ai-title-siyuan',
      '2026-09-11T12:10:00.000Z',
      {
        displayNames: { en: 'AI Title', zh: 'AI 标题' },
        descriptions: { en: 'Generate document titles automatically', zh: '自动生成文档标题' },
      },
    )

    expect(result.schema).toBe(1)
    expect(result.kind).toBe('chart')
    expect(result.meta).toMatchObject({
      source: 'detail',
      stale: false,
      upstreamSchema: 1,
      fetchedAt: '2026-09-11T12:10:00.000Z',
      lastUpdated: Date.UTC(2026, 8, 11),
      summaryGeneration: 'gen-42',
      attribution: { source: 'TCOTC/siyuan-bazaar-stats', license: 'CC BY 4.0' },
    })
    expect(result.package).toMatchObject({
      name: 'ai-title-siyuan',
      displayNames: { en: 'AI Title', zh: 'AI 标题' },
      descriptions: { en: 'Generate document titles automatically', zh: '自动生成文档标题' },
      type: 'plugins',
      repoUrl: 'https://github.com/wmy2981/ai-title-siyuan',
    })
    expect(result.current).toMatchObject({
      downloads: 150,
      downloadDelta24h: 12,
      rating: { average: 4.5, count: 4, distribution: [0, 0, 0, 2, 2] },
      ratingCountDelta24h: 1,
    })
    expect(result.summary).toMatchObject({
      totalPoints: 3,
      observedPoints: 3,
      hasBoundaryBaseline: false,
      spanDays: 22,
      downloads: { start: 100, end: 150, delta: 50, deltaPercent: 50, min: 100, max: 150, pointCount: 3, averagePerDay: 2.27 },
      rating: { start: 4, end: 4.5, delta: 0.5, deltaPercent: 12.5, min: 4, max: 4.5, pointCount: 2 },
      ratings: { start: 2, end: 4, delta: 2, deltaPercent: 100, min: 2, max: 4, pointCount: 2 },
    })
    expect(result.series[0]).toEqual({
      timestamp: Date.UTC(2026, 7, 20),
      iso: '2026-08-20T00:00:00.000Z',
      synthetic: false,
      downloads: 100,
      rating: null,
      ratings: null,
      ratingDistribution: null,
    })
    expect(result.series[2]?.ratingDistribution).toEqual([0, 0, 0, 2, 2])
    expect(result.sparklines).toEqual({ downloads: [100, 120, 150], ratingAverage: [4.0, 4.5] })
    expect(result.links).toEqual({
      self: 'https://charts.test/api/data/chart/wmy2981/ai-title-siyuan',
      svg: 'https://charts.test/api/chart/wmy2981/ai-title-siyuan',
      png: 'https://charts.test/api/png/chart/wmy2981/ai-title-siyuan',
      developer: 'https://charts.test/api/data/developer/wmy2981',
    })
  })

  it('marks carried-forward start baselines as synthetic and filters requested metrics', () => {
    const startSec = Date.UTC(2026, 8, 6) / 1000
    const result = buildChartData(
      samplePackage,
      {
        owner: 'wmy2981',
        repo: 'ai-title-siyuan',
        fullRepo: 'wmy2981/ai-title-siyuan',
        metrics: ['downloads'],
        range: 'custom',
        start: startSec,
        lang: 'en',
      },
      'https://charts.test',
      'https://charts.test/api/data/chart/wmy2981/ai-title-siyuan?metrics=downloads&start=2026-09-06',
      '2026-09-11T12:10:00.000Z',
    )

    expect(result.summary.hasBoundaryBaseline).toBe(true)
    expect(result.summary.totalPoints).toBe(2)
    expect(result.summary.observedPoints).toBe(1)
    expect(result.summary.firstPointAt).toBe(Date.UTC(2026, 8, 6))
    expect(result.summary.firstObservedAt).toBe(Date.UTC(2026, 8, 11))
    expect(result.summary.fullHistory.pointCount).toBe(3)
    expect(result.summary.rating).toBeUndefined()
    expect(result.summary.ratings).toBeUndefined()
    expect(result.series).toEqual([
      { timestamp: Date.UTC(2026, 8, 6), iso: '2026-09-06T00:00:00.000Z', synthetic: true, downloads: 120 },
      { timestamp: Date.UTC(2026, 8, 11), iso: '2026-09-11T00:00:00.000Z', synthetic: false, downloads: 150 },
    ])
  })

  it('throws noHistoryInRange when the requested window contains no observations', () => {
    expect(() =>
      buildChartData(
        samplePackage,
        {
          owner: 'wmy2981',
          repo: 'ai-title-siyuan',
          fullRepo: 'wmy2981/ai-title-siyuan',
          metrics: ['downloads'],
          range: 'custom',
          start: Date.UTC(2020, 0, 1) / 1000,
          end: Date.UTC(2020, 0, 2) / 1000,
          lang: 'en',
        },
        'https://charts.test',
        'https://charts.test/api/data/chart/wmy2981/ai-title-siyuan',
        '2026-09-11T12:10:00.000Z',
      ),
    ).toThrow(ChartError)
  })
})

describe('structured developer data', () => {
  const sampleDev: DeveloperData = {
    owner: 'DevUser',
    author: 'Dev User',
    authors: ['Dev User', 'Dev Studio'],
    totalPackageCount: 4,
    allTypeCounts: { plugins: 2, themes: 1, widgets: 1, icons: 0, templates: 0 },
    packages: [
      {
        name: 'alpha-plugin',
        displayName: 'Alpha 插件',
        description: '第一个插件',
        type: 'plugins',
        repo: 'DevUser/alpha-plugin',
        author: 'Dev User',
        updatedAt: 1790200000_000,
        downloads: 120,
        downloadDelta24h: 25,
        rating: { average: 5, count: 2, distribution: [0, 0, 0, 0, 2] },
        ratingCountDelta24h: 1,
        sparklineDownloads: [95, 120],
        sparklineAverage: [5],
      },
      {
        name: 'beta-theme',
        displayName: 'Beta Theme',
        description: 'Clean theme',
        type: 'themes',
        repo: 'DevUser/beta-theme',
        author: 'Dev User',
        updatedAt: 1790100000_000,
        downloads: 300,
        downloadDelta24h: 5,
        rating: { average: 4, count: 2, distribution: [0, 0, 0, 2, 0] },
        ratingCountDelta24h: 0,
      },
      {
        name: 'gamma-plugin',
        displayName: 'Gamma Plugin',
        type: 'plugins',
        repo: 'DevUser/gamma-plugin',
        author: 'Dev Studio',
        downloads: 80,
      },
    ],
    upstreamSchema: 1,
    summaryMeta: {
      publishedAt: 1790294400_000,
      updatedAt: 1790294500_000,
      generation: 'gen-99',
    },
  }

  it('aggregates developer KPIs, five-star distribution, category breakdown and ranks packages', () => {
    const result = buildDeveloperData(
      sampleDev,
      { owner: 'devuser', sort: 'downloads', lang: 'auto' },
      'https://charts.test',
      'https://charts.test/api/data/developer/devuser',
      '2026-09-25T00:05:00.000Z',
    )

    expect(result.schema).toBe(1)
    expect(result.kind).toBe('developer')
    expect(result.developer).toEqual({
      owner: 'DevUser',
      author: 'Dev User',
      authors: ['Dev User', 'Dev Studio'],
      profileUrl: 'https://github.com/DevUser',
      avatarUrl: 'https://github.com/devuser.png?size=128',
    })
    expect(result.summary).toMatchObject({
      packageCount: 3,
      returnedPackageCount: 3,
      totalPackageCount: 4,
      ratedPackageCount: 2,
      unratedPackageCount: 1,
      totalDownloads: 500,
      averageDownloadsPerPackage: 166.67,
      downloadDelta24h: 30,
      rating: { average: 4.5, count: 4, distribution: [0, 0, 0, 2, 2] },
      ratingCountDelta24h: 1,
      latestPackageUpdatedAt: 1790200000_000,
      topPackage: { name: 'beta-theme', displayName: 'Beta Theme', repo: 'DevUser/beta-theme', downloads: 300 },
    })
    expect(result.categories.counts).toEqual({ plugins: 2, themes: 1, widgets: 0, icons: 0, templates: 0 })
    expect(result.categories.allCounts).toEqual({ plugins: 2, themes: 1, widgets: 1, icons: 0, templates: 0 })
    expect(result.categories.breakdown).toEqual([
      {
        type: 'plugins',
        count: 2,
        share: 0.6667,
        downloads: 200,
        downloadShare: 0.4,
        downloadDelta24h: 25,
        ratedPackageCount: 1,
        rating: { average: 5, count: 2, distribution: [0, 0, 0, 0, 2] },
        ratingCountDelta24h: 1,
      },
      {
        type: 'themes',
        count: 1,
        share: 0.3333,
        downloads: 300,
        downloadShare: 0.6,
        downloadDelta24h: 5,
        ratedPackageCount: 1,
        rating: { average: 4, count: 2, distribution: [0, 0, 0, 2, 0] },
        ratingCountDelta24h: 0,
      },
    ])
    expect(result.packages.map((p) => [p.rank, p.name, p.downloadShare])).toEqual([
      [1, 'beta-theme', 0.6],
      [2, 'alpha-plugin', 0.24],
      [3, 'gamma-plugin', 0.16],
    ])
    expect(result.packages[0]?.links).toEqual({
      data: 'https://charts.test/api/data/chart/DevUser/beta-theme',
      svg: 'https://charts.test/api/chart/DevUser/beta-theme',
      png: 'https://charts.test/api/png/chart/DevUser/beta-theme',
    })
  })

  it('supports every sort order and preserves full summary totals when limit truncates packages', () => {
    const byDelta = buildDeveloperData(
      sampleDev,
      { owner: 'DevUser', sort: 'delta24h', limit: 2, lang: 'en' },
      'https://charts.test',
      'https://charts.test/api/data/developer/DevUser?sort=delta24h&limit=2',
      '2026-09-25T00:05:00.000Z',
    )
    expect(byDelta.summary.packageCount).toBe(3)
    expect(byDelta.summary.returnedPackageCount).toBe(2)
    expect(byDelta.summary.totalDownloads).toBe(500)
    expect(byDelta.packages.map((p) => p.name)).toEqual(['alpha-plugin', 'beta-theme'])

    const byRating = buildDeveloperData(sampleDev, { owner: 'DevUser', sort: 'rating', lang: 'en' }, 'https://charts.test', 'u', '2026-09-25T00:05:00.000Z')
    expect(byRating.packages.map((p) => p.name)).toEqual(['alpha-plugin', 'beta-theme', 'gamma-plugin'])

    const byUpdated = buildDeveloperData(sampleDev, { owner: 'DevUser', sort: 'updated', lang: 'en' }, 'https://charts.test', 'u', '2026-09-25T00:05:00.000Z')
    expect(byUpdated.packages.map((p) => p.name)).toEqual(['alpha-plugin', 'beta-theme', 'gamma-plugin'])

    const byName = buildDeveloperData(sampleDev, { owner: 'DevUser', sort: 'name', lang: 'en' }, 'https://charts.test', 'u', '2026-09-25T00:05:00.000Z')
    expect(byName.packages.map((p) => p.name)).toEqual(['alpha-plugin', 'beta-theme', 'gamma-plugin'])
  })

  it('sorts delta24h deterministically when multiple packages lack downloadDelta24h', () => {
    const withMissing: DeveloperData = {
      ...sampleDev,
      packages: [
        { ...sampleDev.packages[2]!, name: 'missing-low', downloads: 10, downloadDelta24h: undefined },
        { ...sampleDev.packages[2]!, name: 'negative-delta', downloads: 5, downloadDelta24h: -2 },
        { ...sampleDev.packages[2]!, name: 'missing-high', downloads: 200, downloadDelta24h: undefined },
        { ...sampleDev.packages[2]!, name: 'positive-delta', downloads: 1, downloadDelta24h: 3 },
      ],
    }
    const result = buildDeveloperData(withMissing, { owner: 'DevUser', sort: 'delta24h', lang: 'en' }, 'https://charts.test', 'u', '2026-09-25T00:05:00.000Z')
    expect(result.packages.map((p) => p.name)).toEqual(['positive-delta', 'negative-delta', 'missing-high', 'missing-low'])
  })

  it('omits aggregated distribution when any rated package lacks a five-star histogram', () => {
    const partial: DeveloperData = {
      ...sampleDev,
      packages: [{ ...sampleDev.packages[0]! }, { ...sampleDev.packages[1]!, rating: { average: 4, count: 2 } }],
    }
    const result = buildDeveloperData(partial, { owner: 'DevUser', sort: 'downloads', lang: 'en' }, 'https://charts.test', 'u', '2026-09-25T00:05:00.000Z')
    expect(result.summary.rating).toEqual({ average: 4.5, count: 4, distribution: null })
  })
})

describe('structured error payloads and status mapping', () => {
  it('maps error codes to semantic REST HTTP status codes', () => {
    expect(errorHttpStatus('unknownChartDataParameter')).toBe(400)
    expect(errorHttpStatus('unknownSort')).toBe(400)
    expect(errorHttpStatus('packageNotFound')).toBe(404)
    expect(errorHttpStatus('developerNotFound')).toBe(404)
    expect(errorHttpStatus('invalidDataUrl')).toBe(404)
    expect(errorHttpStatus('noHistoryInRange')).toBe(404)
    expect(errorHttpStatus('dataMethodNotAllowed')).toBe(405)
    expect(errorHttpStatus('dataSourceError')).toBe(502)
    expect(errorHttpStatus('unsupportedSchema')).toBe(502)
    expect(errorHttpStatus('dataSourceUnavailable')).toBe(503)
    expect(errorHttpStatus('renderFailed')).toBe(500)
    expect(isUpstreamError('dataSourceUnavailable')).toBe(true)
    expect(isUpstreamError('dataSourceError')).toBe(true)
    expect(isUpstreamError('unsupportedSchema')).toBe(false)
    expect(isUpstreamError('renderFailed')).toBe(false)
    expect(isUpstreamError('packageNotFound')).toBe(false)
    expect(isUpstreamError('unknownSort')).toBe(false)
  })

  it('builds bilingual error responses honoring the requested top-level language', () => {
    const err = new ChartError('packageNotFound', { repo: 'a/b' })
    const en = buildErrorData(err, 'auto')
    expect(en.status).toBe(404)
    expect(en.body.error.message).toBe('Package not found')
    expect(en.body.error.localized.zh.message).toBe('未找到集市包')
    expect(en.body.error.params).toEqual({ repo: 'a/b' })

    const zh = buildErrorData(err, 'zh')
    expect(zh.body.error.message).toBe('未找到集市包')
    expect(zh.body.error.localized.en.message).toBe('Package not found')
  })
})
