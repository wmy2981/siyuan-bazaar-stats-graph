/** Upstream contract: mirror fallback, snapshot replay and error mapping. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ChartError,
  loadAvatar,
  loadDeveloper,
  loadDeveloperData,
  loadLocalizedMeta,
  loadLocalizedNames,
  loadPackage,
  loadPackageData,
  loadPackageIcons,
} from '../src/data'
import { localizeError } from '../src/i18n'

const summary = { packages: [{ name: 'sample', repo: 'owner/repo' }] }
const detail = { name: 'sample', repo: 'owner/repo', current: { d: 42 }, history: [{ t: 100, d: 20, x: [1, 0, 0, 0, 1] }] }
const mockFetch = (routes: Record<string, () => Response>) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const handler = routes[String(input)]
    return handler?.() ?? new Response('not found', { status: 404 })
  })
afterEach(() => vi.restoreAllMocks())

describe('package data', () => {
  it('resolves repositories and derives rating distribution', async () => {
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json(summary),
      'https://github.mytemos.com/siyuan-bazaar-stats/data/packages/sample.json': () => Response.json(detail),
    })
    const result = await loadPackage('owner/repo')
    expect(result.history).toEqual([{ t: 100_000, d: 20, a: 3, c: 2 }])
    expect(vi.mocked(fetch).mock.calls[0]?.[1]).toMatchObject({ cf: { cacheEverything: false, cacheTtl: 0 } })
  })
  it('falls back to the primary host when the mirror is down', async () => {
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => new Response('unavailable', { status: 503 }),
      'https://siyuan-bazaar-stats.mytemos.com/data/summary.json': () => Response.json(summary),
      'https://github.mytemos.com/siyuan-bazaar-stats/data/packages/sample.json': () => new Response('not found', { status: 404 }),
      'https://siyuan-bazaar-stats.mytemos.com/data/packages/sample.json': () => Response.json(detail),
    })
    expect(await loadPackage('owner/repo')).toEqual({ name: 'sample', displayName: 'sample', history: [{ t: 100_000, d: 20, a: 3, c: 2 }] })
  })
  it('converts upstream Unix seconds to SVG milliseconds', async () => {
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json(summary),
      'https://github.mytemos.com/siyuan-bazaar-stats/data/packages/sample.json': () => Response.json({ ...detail, history: [{ t: 1787702400, d: 42 }] }),
    })
    const result = await loadPackage('owner/repo')
    expect(new Date(result.history[0]!.t).toISOString()).toBe('2026-08-26T00:00:00.000Z')
  })
  it('matches full GitHub URLs and ignores non-GitHub repos', async () => {
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () =>
        Response.json({
          packages: [
            { name: 'a', repo: 'https://github.com/Owner/Repo.git' },
            { name: 'b', repo: 'https://evil.test/owner/repo' },
          ],
        }),
      'https://github.mytemos.com/siyuan-bazaar-stats/data/packages/a.json': () => Response.json({ ...detail, name: 'a' }),
    })
    expect((await loadPackage('OWNER/REPO')).history[0]?.d).toBe(20)
  })
  it('falls back to raw snapshots and restores full-snapshot rating state', async () => {
    const lines = [
      JSON.stringify({ t: 1, full: true, p: { sample: { d: 10, x: [0, 0, 0, 1, 0] } } }),
      JSON.stringify({ t: 2, p: { sample: { d: 12 } } }),
      JSON.stringify({ t: 3, p: { other: { d: 50 } } }),
    ].join('\n')
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json(summary),
      'https://github.mytemos.com/siyuan-bazaar-stats/data/packages/sample.json': () => new Response('unavailable', { status: 503 }),
      'https://raw.githubusercontent.com/TCOTC/siyuan-bazaar-stats/main/data/snapshots/2026-10.jsonl': () => new Response(lines),
    })
    const result = await loadPackage('owner/repo')
    expect(result.history).toEqual([
      { t: 1000, d: 10, a: 4, c: 1 },
      { t: 2000, d: 12, a: 4, c: 1 },
    ])
    expect(result.stale).toBe(true)
  })
  it('ignores a detail document for another package and replays snapshots', async () => {
    const lines = JSON.stringify({ t: 1, full: true, p: { sample: { d: 10 } } })
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json(summary),
      'https://github.mytemos.com/siyuan-bazaar-stats/data/packages/sample.json': () => Response.json({ ...detail, name: 'other' }),
      'https://raw.githubusercontent.com/TCOTC/siyuan-bazaar-stats/main/data/snapshots/2026-10.jsonl': () => new Response(lines),
    })
    expect(await loadPackage('owner/repo')).toEqual({ name: 'sample', displayName: 'sample', history: [{ t: 1000, d: 10 }], stale: true })
  })
  it('ignores a detail document without usable history and replays snapshots', async () => {
    const lines = JSON.stringify({ t: 1, full: true, p: { sample: { d: 10 } } })
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json(summary),
      'https://github.mytemos.com/siyuan-bazaar-stats/data/packages/sample.json': () => Response.json({ ...detail, history: [] }),
      'https://raw.githubusercontent.com/TCOTC/siyuan-bazaar-stats/main/data/snapshots/2026-10.jsonl': () => new Response(lines),
    })
    expect(await loadPackage('owner/repo')).toEqual({ name: 'sample', displayName: 'sample', history: [{ t: 1000, d: 10 }], stale: true })
  })
  it('ignores rating fields a snapshot must never carry', async () => {
    const lines = [
      JSON.stringify({ t: 1, full: true, p: { sample: { d: 10 } } }),
      JSON.stringify({ t: 2, p: { sample: { d: 12, a: 3, c: 2 } } }),
      JSON.stringify({ t: 3, p: { sample: { d: 14, x: [1, 0, 0, 0, 0] } } }),
    ].join('\n')
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json(summary),
      'https://github.mytemos.com/siyuan-bazaar-stats/data/packages/sample.json': () => new Response('unavailable', { status: 503 }),
      'https://raw.githubusercontent.com/TCOTC/siyuan-bazaar-stats/main/data/snapshots/2026-10.jsonl': () => new Response(lines),
    })
    const result = await loadPackage('owner/repo')
    expect(result.history).toEqual([
      { t: 1000, d: 10 },
      { t: 2000, d: 12 },
      { t: 3000, d: 14, a: 1, c: 1 },
    ])
  })
  it('encodes package names that contain spaces or plus signs', async () => {
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json({ packages: [{ name: 'Dark+', repo: 'owner/dark' }] }),
      'https://github.mytemos.com/siyuan-bazaar-stats/data/packages/Dark%2B.json': () => Response.json({ ...detail, name: 'Dark+' }),
    })
    expect((await loadPackage('owner/dark')).history[0]?.d).toBe(20)
  })
  it('refuses an artifact written for another schema instead of replaying snapshots', async () => {
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json(summary),
      'https://github.mytemos.com/siyuan-bazaar-stats/data/packages/sample.json': () => Response.json({ ...detail, schema: 2 }),
      'https://raw.githubusercontent.com/TCOTC/siyuan-bazaar-stats/main/data/snapshots/2026-10.jsonl': () => new Response(''),
    })
    const error = await loadPackage('owner/repo').catch((cause) => cause as ChartError)
    expect(error.code).toBe('unsupportedSchema')
    expect(error.values).toEqual({ schema: '2', supported: '1' })
    expect(localizeError(error.code, error.values, 'zh').hint).toContain('2')
  })
  it('accepts artifacts that predate the schema field', async () => {
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json(summary),
      'https://github.mytemos.com/siyuan-bazaar-stats/data/packages/sample.json': () => Response.json(detail),
    })
    expect((await loadPackage('owner/repo')).stale).toBeUndefined()
  })
  it('returns a useful error for an unknown repository', async () => {
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json({ packages: [] }),
      'https://bazaar.b3logfile.com/bazaar/index.json': () => Response.json({ packages: {} }),
    })
    await expect(loadPackage('owner/unknown')).rejects.toThrow('Package not found')
  })
  it('builds the default error text from the bilingual catalog', () => {
    const error = new ChartError('packageNotFound', { repo: 'owner/missing' })
    expect(error.message).toBe('Package not found')
    expect(error.hint).toBe('No bazaar package matches github.com/owner/missing. Check owner/repo and package availability.')
    expect(localizeError(error.code, error.values, 'zh')).toEqual({
      message: '未找到集市包',
      hint: '思源集市里没有与 github.com/owner/missing 匹配的包，请检查 owner/repo 以及该包是否已上架。',
    })
  })
  it('keeps the upstream status code in both error hints', async () => {
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => new Response('down', { status: 503 }),
      'https://siyuan-bazaar-stats.mytemos.com/data/summary.json': () => new Response('down', { status: 503 }),
    })
    const error = await loadPackage('owner/repo').catch((cause) => cause as ChartError)
    expect(error).toBeInstanceOf(ChartError)
    expect(error.code).toBe('dataSourceError')
    expect(error.values).toEqual({ status: 503 })
    expect(error.hint).toContain('503')
    expect(localizeError(error.code, error.values, 'zh').hint).toBe('上游状态码 503，请稍后重试。')
  })
})

describe('developer data', () => {
  const richSummary = {
    schema: 1,
    publishedAt: 1790294400,
    updatedAt: 1790294500,
    packages: [
      {
        name: 'alpha-plugin',
        type: 'plugins',
        repo: 'DevUser/alpha-plugin',
        author: 'Dev User',
        displayName: 'Alpha 插件',
        downloads: 120,
        downloadDelta24h: 10,
        rating: { average: 5, count: 2, distribution: [0, 0, 0, 0, 2] },
        ratingCountDelta24h: 1,
      },
      {
        name: 'beta-theme',
        type: 'themes',
        repo: 'https://github.com/DevUser/beta-theme.git',
        author: 'Dev User',
        displayName: 'Beta Theme',
        downloads: 300,
        downloadDelta24h: 5,
        rating: { average: 4, count: 2, distribution: [0, 0, 0, 2, 0] },
        ratingCountDelta24h: 0,
      },
      {
        name: 'gamma-widget',
        repo: 'DevUser/gamma-widget',
        downloads: 50,
      },
      {
        name: 'other-pkg',
        type: 'plugins',
        repo: 'someone-else/other-pkg',
        downloads: 999,
      },
    ],
  }

  it('aggregates downloads, weighted ratings, categories and sorts packages', async () => {
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json(richSummary),
    })
    const profile = await loadDeveloper('devuser')
    expect(profile.owner).toBe('DevUser')
    expect(profile.author).toBe('Dev User')
    expect(profile.packageCount).toBe(3)
    expect(profile.ratedPackageCount).toBe(2)
    expect(profile.totalDownloads).toBe(470)
    expect(profile.downloadDelta24h).toBe(15)
    expect(profile.ratingCount).toBe(4)
    expect(profile.ratingAverage).toBe(4.5)
    expect(profile.ratingCountDelta24h).toBe(1)
    expect(profile.typeCounts).toEqual({ plugins: 1, themes: 1 })
    expect(profile.packages.map((p) => p.name)).toEqual(['beta-theme', 'alpha-plugin', 'gamma-widget'])
    expect(profile.packages[2]?.displayName).toBe('gamma-widget')
    expect(profile.lastUpdated).toBe(1790294400 * 1000)
  })

  it('filters by package type and rejects an empty filtered set', async () => {
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json(richSummary),
    })
    const themes = await loadDeveloper('devuser', ['themes'])
    expect(themes.packageCount).toBe(1)
    expect(themes.totalDownloads).toBe(300)
    expect(themes.ratingAverage).toBe(4)

    const empty = await loadDeveloper('devuser', ['icons']).catch((cause) => cause as ChartError)
    expect(empty).toBeInstanceOf(ChartError)
    expect(empty.code).toBe('noPackagesInType')
    expect(empty.values).toEqual({ owner: 'DevUser' })
  })

  it('returns developerNotFound for unknown owners and refuses unknown schema', async () => {
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json(richSummary),
    })
    const missing = await loadDeveloper('nobody').catch((cause) => cause as ChartError)
    expect(missing.code).toBe('developerNotFound')
    expect(missing.values).toEqual({ owner: 'nobody' })

    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json({ ...richSummary, schema: 2 }),
    })
    const badSchema = await loadDeveloper('devuser').catch((cause) => cause as ChartError)
    expect(badSchema.code).toBe('unsupportedSchema')
  })

  it('fetches and base64-encodes a GitHub avatar and degrades gracefully on failure', async () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
    mockFetch({
      'https://github.com/devuser.png?size=64': () => new Response(pngBytes, { headers: { 'Content-Type': 'image/png' } }),
      'https://github.com/badmime.png?size=64': () => new Response('<svg/>', { headers: { 'Content-Type': 'image/svg+xml' } }),
      'https://github.com/huge.png?size=64': () => new Response(new Uint8Array(200_000), { headers: { 'Content-Type': 'image/png' } }),
    })
    const uri = await loadAvatar('DevUser')
    expect(uri).toBe('data:image/png;base64,iVBORw==')
    // Non-raster MIME types, oversized payloads and missing users fall back cleanly.
    expect(await loadAvatar('badmime')).toBeUndefined()
    expect(await loadAvatar('huge')).toBeUndefined()
    expect(await loadAvatar('missing')).toBeUndefined()
  })

  it('resolves English and Chinese package display names from official bazaar stage catalogs', async () => {
    mockFetch({
      'https://siyuan-sync.b3logfile.com/apis/siyuan/version?ver=3.8.0': () => Response.json({ bazaar: '07c5b6eb31bbda2ce289aba01ac38aebc77aa73f' }),
      'https://oss.b3logfile.com/bazaar@07c5b6eb31bbda2ce289aba01ac38aebc77aa73f/stage/plugins.json': () =>
        Response.json({
          repos: [
            { package: { name: 'some-settings-siyuan', displayName: { default: 'Some Settings', 'zh-CN': '一些设置' } } },
            { package: { name: 'encoded-pkg', displayName: { default: 'A &amp; B', zh_CN: '甲 &amp; 乙' } } },
          ],
        }),
    })
    const names = await loadLocalizedNames([
      { name: 'some-settings-siyuan', displayName: '一些设置', type: 'plugins', repo: 'wmy2981/some-settings-siyuan', downloads: 385, ratingCount: 2 },
      { name: 'encoded-pkg', displayName: '甲 & 乙', type: 'plugins', repo: 'wmy2981/encoded-pkg', downloads: 100, ratingCount: 0 },
    ])
    expect(names.get('plugins:some-settings-siyuan')).toEqual({ en: 'Some Settings', zh: '一些设置' })
    expect(names.get('plugins:encoded-pkg')).toEqual({ en: 'A & B', zh: '甲 & 乙' })
  })

  it('falls back to the package slug for English when catalog lookup fails on CJK summary names', async () => {
    mockFetch({
      'https://siyuan-sync.b3logfile.com/apis/siyuan/version?ver=3.8.0': () => new Response('down', { status: 503 }),
    })
    const names = await loadLocalizedNames([
      { name: 'some-settings-siyuan', displayName: '一些设置', type: 'plugins', repo: 'wmy2981/some-settings-siyuan', downloads: 385, ratingCount: 2 },
      { name: 'opencode-go-siyuan', displayName: 'OpenCode Go', type: 'plugins', repo: 'wmy2981/opencode-go-siyuan', downloads: 184, ratingCount: 1 },
    ])
    expect(names.get('plugins:some-settings-siyuan')).toEqual({ en: 'some-settings-siyuan', zh: '一些设置' })
    expect(names.get('plugins:opencode-go-siyuan')).toEqual({ en: 'OpenCode Go', zh: 'OpenCode Go' })
  })

  it('fetches allowed package icons in parallel and omits missing, failing or disallowed icons', async () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
    mockFetch({
      'https://oss.b3logfile.com/package/wmy2981/ok-pkg@1234567/icon.png': () => new Response(pngBytes, { headers: { 'Content-Type': 'image/png' } }),
      'https://oss.b3logfile.com/package/wmy2981/down-pkg@1234567/icon.png': () => new Response('down', { status: 503 }),
      'https://evil.example/icon.png': () => new Response(pngBytes, { headers: { 'Content-Type': 'image/png' } }),
    })
    const icons = await loadPackageIcons([
      {
        name: 'ok-pkg',
        displayName: 'OK',
        iconURL: 'https://oss.b3logfile.com/package/wmy2981/ok-pkg@1234567/icon.png',
        type: 'plugins',
        repo: 'wmy2981/ok-pkg',
        downloads: 100,
        ratingCount: 0,
      },
      {
        name: 'down-pkg',
        displayName: 'Down',
        iconURL: 'https://oss.b3logfile.com/package/wmy2981/down-pkg@1234567/icon.png',
        type: 'plugins',
        repo: 'wmy2981/down-pkg',
        downloads: 50,
        ratingCount: 0,
      },
      {
        name: 'evil-pkg',
        displayName: 'Evil',
        iconURL: 'https://evil.example/icon.png',
        type: 'plugins',
        repo: 'wmy2981/evil-pkg',
        downloads: 20,
        ratingCount: 0,
      },
      { name: 'no-icon-pkg', displayName: 'None', type: 'plugins', repo: 'wmy2981/no-icon-pkg', downloads: 10, ratingCount: 0 },
    ])
    expect(icons.get('plugins:ok-pkg')).toBe('data:image/png;base64,iVBORw==')
    expect(icons.has('plugins:down-pkg')).toBe(false)
    expect(icons.has('plugins:evil-pkg')).toBe(false)
    expect(icons.has('plugins:no-icon-pkg')).toBe(false)
  })

  it('loads rich package data including five-star histograms, deltas, sparklines and summary metadata', async () => {
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () =>
        Response.json({
          schema: 1,
          publishedAt: 1790294400,
          updatedAt: 1790294500,
          generation: 'gen-1',
          packages: [
            {
              name: 'sample',
              type: 'plugins',
              repo: 'Owner/Repo',
              author: 'Owner',
              displayName: '示例插件',
              description: '摘要描述',
              iconURL: 'https://oss.b3logfile.com/package/Owner/Repo@abc/icon.png',
              downloads: 42,
              downloadDelta24h: 7,
              rating: { average: 4.5, count: 2, distribution: [0, 0, 0, 1, 1] },
              ratingCountDelta24h: 1,
              sparklineDownloads: [20, 30, 42],
              sparklineAverage: [4.0, 4.5],
              updatedAt: 1790200000,
            },
          ],
        }),
      'https://github.mytemos.com/siyuan-bazaar-stats/data/packages/sample.json': () =>
        Response.json({
          schema: 1,
          name: 'sample',
          type: 'plugins',
          repo: 'Owner/Repo',
          author: 'Owner',
          displayName: '示例插件',
          description: '详情描述',
          updatedAt: 1790210000,
          current: { d: 42, x: [0, 0, 0, 1, 1] },
          history: [
            { t: 1787702400, d: 20 },
            { t: 1790294400, d: 42, x: [0, 0, 0, 1, 1] },
          ],
        }),
    })
    const result = await loadPackageData('owner/repo')
    expect(result).toMatchObject({
      name: 'sample',
      displayName: '示例插件',
      description: '详情描述',
      type: 'plugins',
      repo: 'Owner/Repo',
      author: 'Owner',
      updatedAt: 1790210000 * 1000,
      source: 'detail',
      stale: false,
      current: {
        downloads: 42,
        downloadDelta24h: 7,
        rating: { average: 4.5, count: 2, distribution: [0, 0, 0, 1, 1] },
        ratingCountDelta24h: 1,
      },
      sparklineDownloads: [20, 30, 42],
      sparklineAverage: [4.0, 4.5],
      summaryMeta: {
        publishedAt: 1790294400 * 1000,
        updatedAt: 1790294500 * 1000,
        generation: 'gen-1',
      },
    })
    expect(result.history).toEqual([
      { t: 1787702400 * 1000, d: 20 },
      { t: 1790294400 * 1000, d: 42, a: 4.5, c: 2, x: [0, 0, 0, 1, 1] },
    ])
  })

  it('loads rich developer data with unfiltered category totals and localized descriptions', async () => {
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json(richSummary),
      'https://siyuan-sync.b3logfile.com/apis/siyuan/version?ver=3.8.0': () => Response.json({ bazaar: '07c5b6eb31bbda2ce289aba01ac38aebc77aa73f' }),
      'https://oss.b3logfile.com/bazaar@07c5b6eb31bbda2ce289aba01ac38aebc77aa73f/stage/plugins.json': () =>
        Response.json({
          repos: [
            {
              package: {
                name: 'alpha-plugin',
                displayName: { default: 'Alpha Plugin', 'zh-CN': 'Alpha 插件' },
                description: { default: 'Alpha description', zh_CN: 'Alpha 描述' },
              },
            },
          ],
        }),
    })
    const data = await loadDeveloperData('devuser', ['plugins'])
    expect(data.owner).toBe('DevUser')
    expect(data.totalPackageCount).toBe(3)
    expect(data.allTypeCounts).toEqual({ plugins: 1, themes: 1, widgets: 0, icons: 0, templates: 0 })
    expect(data.packages).toHaveLength(1)
    expect(data.packages[0]?.rating?.distribution).toEqual([0, 0, 0, 0, 2])

    const meta = await loadLocalizedMeta(data.packages)
    expect(meta.get('plugins:alpha-plugin')).toEqual({
      displayNames: { en: 'Alpha Plugin', zh: 'Alpha 插件' },
      descriptions: { en: 'Alpha description', zh: 'Alpha 描述' },
    })
  })

  it('keeps localized metadata distinct for same-name packages across types and honors custom SiYuan version', async () => {
    mockFetch({
      'https://siyuan-sync.b3logfile.com/apis/siyuan/version?ver=3.9.0': () => Response.json({ bazaar: 'abcdef1234567890' }),
      'https://oss.b3logfile.com/bazaar@abcdef1234567890/stage/plugins.json': () =>
        Response.json({
          repos: [{ package: { name: 'shared-name', displayName: { default: 'Shared Plugin', 'zh-CN': '同名插件' } } }],
        }),
      'https://oss.b3logfile.com/bazaar@abcdef1234567890/stage/themes.json': () =>
        Response.json({
          repos: [{ package: { name: 'shared-name', displayName: { default: 'Shared Theme', 'zh-CN': '同名主题' } } }],
        }),
    })
    const meta = await loadLocalizedMeta(
      [
        { name: 'shared-name', displayName: '同名插件', type: 'plugins' },
        { name: 'shared-name', displayName: '同名主题', type: 'themes' },
      ],
      '3.9.0',
    )
    expect(meta.get('plugins:shared-name')?.displayNames).toEqual({ en: 'Shared Plugin', zh: '同名插件' })
    expect(meta.get('themes:shared-name')?.displayNames).toEqual({ en: 'Shared Theme', zh: '同名主题' })
  })

  it('blocks icon and avatar redirects to disallowed hosts while allowing GitHub avatar redirects', async () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
    const fetched: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      fetched.push(url)
      if (url === 'https://oss.b3logfile.com/package/owner/open-redirect@1/icon.png') {
        return new Response(null, { status: 302, headers: { Location: 'https://evil.example/secret.png' } })
      }
      if (url === 'https://github.com/gooduser.png?size=64') {
        return new Response(null, { status: 302, headers: { Location: 'https://avatars.githubusercontent.com/u/123?s=64' } })
      }
      if (url === 'https://avatars.githubusercontent.com/u/123?s=64') {
        return new Response(pngBytes, { headers: { 'Content-Type': 'image/png' } })
      }
      if (url === 'https://github.com/badredirect.png?size=64') {
        return new Response(null, { status: 302, headers: { Location: 'https://evil.example/avatar.png' } })
      }
      return new Response('not found', { status: 404 })
    })

    const icons = await loadPackageIcons([
      {
        name: 'open-redirect',
        displayName: 'Redirect',
        iconURL: 'https://oss.b3logfile.com/package/owner/open-redirect@1/icon.png',
        type: 'plugins',
        repo: 'owner/open-redirect',
        downloads: 10,
        ratingCount: 0,
      },
    ])
    expect(icons.has('plugins:open-redirect')).toBe(false)
    expect(await loadAvatar('gooduser')).toBe('data:image/png;base64,iVBORw==')
    expect(await loadAvatar('badredirect')).toBeUndefined()
    expect(fetched.some((url) => url.includes('evil.example'))).toBe(false)
  })

  it('cancels chunked raster responses immediately once the byte cap is exceeded', async () => {
    let pulledChunks = 0
    let canceled = false
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulledChunks++
        controller.enqueue(new Uint8Array(40 * 1024))
      },
      cancel() {
        canceled = true
      },
    })
    mockFetch({
      'https://github.com/chunkedhuge.png?size=64': () => new Response(stream, { headers: { 'Content-Type': 'image/png' } }),
    })
    expect(await loadAvatar('chunkedhuge')).toBeUndefined()
    expect(canceled).toBe(true)
    // 128 KiB cap is exceeded on the 4th 40 KiB chunk (160 KiB); reader stops immediately.
    expect(pulledChunks).toBeLessThanOrEqual(5)
  })

  it('streams multi-chunk monthly JSONL snapshots split mid-line', async () => {
    const encoder = new TextEncoder()
    const payload = [
      JSON.stringify({ t: 10, full: true, p: { sample: { d: 5, x: [0, 0, 0, 0, 1] } } }),
      JSON.stringify({ t: 20, p: { sample: { d: 8 } } }),
    ].join('\n')
    const midpoint = Math.floor(payload.length / 2)
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(payload.slice(0, midpoint)))
        controller.enqueue(encoder.encode(payload.slice(midpoint)))
        controller.close()
      },
    })
    mockFetch({
      'https://github.mytemos.com/siyuan-bazaar-stats/data/summary.json': () => Response.json(summary),
      'https://github.mytemos.com/siyuan-bazaar-stats/data/packages/sample.json': () => new Response('down', { status: 503 }),
      'https://raw.githubusercontent.com/TCOTC/siyuan-bazaar-stats/main/data/snapshots/2026-10.jsonl': () => new Response(stream),
    })
    const result = await loadPackage('owner/repo')
    expect(result.history).toEqual([
      { t: 10_000, d: 5, a: 5, c: 1 },
      { t: 20_000, d: 8, a: 5, c: 1 },
    ])
  })

  it('enforces stricter per-icon and total payload budgets in PNG mode', async () => {
    const fiftyKb = new Uint8Array(50 * 1024).fill(1)
    const eightyKb = new Uint8Array(80 * 1024).fill(2)
    mockFetch({
      'https://oss.b3logfile.com/package/owner/a@1/icon.png': () => new Response(fiftyKb, { headers: { 'Content-Type': 'image/png' } }),
      'https://oss.b3logfile.com/package/owner/b@1/icon.png': () => new Response(eightyKb, { headers: { 'Content-Type': 'image/png' } }),
      'https://oss.b3logfile.com/package/owner/c@1/icon.png': () => new Response(fiftyKb, { headers: { 'Content-Type': 'image/png' } }),
      'https://oss.b3logfile.com/package/owner/d@1/icon.png': () => new Response(fiftyKb, { headers: { 'Content-Type': 'image/png' } }),
    })
    const pkgs = [
      {
        name: 'a',
        displayName: 'A',
        iconURL: 'https://oss.b3logfile.com/package/owner/a@1/icon.png',
        type: 'plugins' as const,
        repo: 'owner/a',
        downloads: 40,
        ratingCount: 0,
      },
      {
        name: 'b',
        displayName: 'B',
        iconURL: 'https://oss.b3logfile.com/package/owner/b@1/icon.png',
        type: 'plugins' as const,
        repo: 'owner/b',
        downloads: 30,
        ratingCount: 0,
      },
      {
        name: 'c',
        displayName: 'C',
        iconURL: 'https://oss.b3logfile.com/package/owner/c@1/icon.png',
        type: 'plugins' as const,
        repo: 'owner/c',
        downloads: 20,
        ratingCount: 0,
      },
      {
        name: 'd',
        displayName: 'D',
        iconURL: 'https://oss.b3logfile.com/package/owner/d@1/icon.png',
        type: 'plugins' as const,
        repo: 'owner/d',
        downloads: 10,
        ratingCount: 0,
      },
    ]
    // In PNG mode: per-icon cap is 64 KiB (b=80 KiB rejected), and with custom 120 KiB total cap only a + c fit.
    const pngIcons = await loadPackageIcons(pkgs, { png: true, maxTotalBytes: 120 * 1024 })
    expect(pngIcons.has('plugins:a')).toBe(true)
    expect(pngIcons.has('plugins:b')).toBe(false)
    expect(pngIcons.has('plugins:c')).toBe(true)
    expect(pngIcons.has('plugins:d')).toBe(false)
  })
})
