/** Worker contract: routing, caching, error surfaces and response headers. */
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const summary = {
  schema: 1,
  publishedAt: 1790294400,
  packages: [
    {
      name: 'sample',
      type: 'plugins',
      repo: 'owner/repo',
      author: 'owner',
      displayName: 'Sample Plugin',
      iconURL: 'https://oss.b3logfile.com/package/owner/repo@1234567/icon.png',
      downloads: 42,
      downloadDelta24h: 5,
      rating: { average: 4.5, count: 2, distribution: [0, 0, 0, 1, 1] },
      ratingCountDelta24h: 1,
    },
  ],
}
const detail = {
  name: 'sample',
  repo: 'owner/repo',
  current: { d: 42 },
  history: [
    { t: 1787702400, d: 20 },
    { t: 1790294400, d: 42, a: 4.5, c: 2 },
  ],
}

// Stub the Worker-only modules so the entry point can run under Node.
vi.mock('cloudflare:workers', () => ({ waitUntil: (promise: Promise<unknown>) => promise.catch(() => {}) }))
// The real rasteriser needs wasm and Google Fonts; its output is a stub here.
vi.mock('../src/png', () => ({ svgToPng: vi.fn(async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) }))
vi.stubGlobal('caches', { default: { match: vi.fn(async () => undefined), put: vi.fn(async () => undefined) } })
vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
  const url = String(input)
  if (url.endsWith('/summary.json')) return Response.json(summary)
  if (url.endsWith('/packages/sample.json')) return Response.json(detail)
  return new Response('not found', { status: 404 })
})
const { default: worker } = await import('../src/index')
const { svgToPng } = await import('../src/png')

describe('chart builder page', () => {
  it.each(['/', '/index.html'])('serves the interactive demo at %s', async (path) => {
    const response = await worker.fetch(new Request(`https://charts.test${path}`))
    const body = await response.text()
    expect(response.headers.get('content-type')).toContain('text/html')
    expect(response.headers.get('content-security-policy')).toContain("script-src 'unsafe-inline'")
    expect(response.headers.get('content-security-policy')).toContain('https://static.cloudflareinsights.com')
    expect(response.headers.get('content-security-policy')).toContain("img-src 'self' data: blob:")
    expect(body).toContain('id="chart-form"')
    expect(body).toContain('value="wmy2981/ai-title-siyuan"')
    expect(body).toContain('data-copy-key="markdown"')
    expect(body).toContain('name="color-scheme" content="light dark"')
    expect(body).toContain('data-page-theme-mode="auto"')
    expect(body).toContain('data-page-theme-mode="dark"')
    expect(body).toContain('siyuan-bazaar-page-theme')
    expect(body).not.toContain('/*__STYLE__*/')
    expect(body).not.toContain('/*__SCRIPT__*/')
  })
  it('supports HEAD for the demo page', async () => {
    const response = await worker.fetch(new Request('https://charts.test/', { method: 'HEAD' }))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/html')
    expect(await response.text()).toBe('')
  })
  it('serves a crawlable robots.txt', async () => {
    const response = await worker.fetch(new Request('https://charts.test/robots.txt'))
    expect(response.headers.get('content-type')).toContain('text/plain')
    expect(await response.text()).toContain('User-agent: *')
  })
})

describe('OpenAPI description', () => {
  it('serves the YAML document from src/openapi.yaml verbatim', async () => {
    const response = await worker.fetch(new Request('https://charts.test/openapi.yaml'))
    expect(response.headers.get('content-type')).toBe('application/yaml; charset=utf-8')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('cache-control')).toContain('max-age=300')
    const spec = readFileSync(new URL('../src/openapi.yaml', import.meta.url), 'utf8')
    expect(await response.text()).toBe(spec)
  })
  it('supports HEAD and rejects other methods', async () => {
    const head = await worker.fetch(new Request('https://charts.test/openapi.yaml', { method: 'HEAD' }))
    expect(head.status).toBe(200)
    expect(head.headers.get('content-type')).toBe('application/yaml; charset=utf-8')
    expect(await head.text()).toBe('')
    const post = await worker.fetch(new Request('https://charts.test/openapi.yaml', { method: 'POST' }))
    expect(post.status).toBe(405)
    expect(post.headers.get('allow')).toBe('GET, HEAD')
  })
})

describe('API reference', () => {
  const swaggerFiles: Record<string, string> = {
    '/docs/swagger-ui.css': readFileSync(new URL('../node_modules/swagger-ui-dist/swagger-ui.css', import.meta.url), 'utf8'),
    '/docs/swagger-ui-bundle.js': readFileSync(new URL('../node_modules/swagger-ui-dist/swagger-ui-bundle.js', import.meta.url), 'utf8'),
  }
  const docsEnv = {
    ASSETS: {
      fetch: async (input: RequestInfo | URL) => {
        const pathname = new URL(input instanceof Request ? input.url : String(input)).pathname
        const content = swaggerFiles[pathname]
        return content === undefined ? new Response('Not found', { status: 404 }) : new Response(content, { status: 200 })
      },
    },
  }
  it.each(['/docs', '/docs/'])('serves the Swagger UI page at %s', async (path) => {
    const response = await worker.fetch(new Request(`https://charts.test${path}`), docsEnv)
    const body = await response.text()
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8')
    const csp = response.headers.get('content-security-policy')!
    expect(csp).toContain("script-src 'self'")
    expect(csp).toContain("connect-src 'self' https://siyuan-bazaar-stats-graph.sr1.cc.cd")
    expect(csp).toContain("img-src 'self' data:")
    // Nothing from a third party, and no inline script, so the CSP needs no exception.
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'")
    expect(body).toContain('id="swagger-ui"')
    expect(body).toContain('rel="stylesheet" href="/docs/swagger-ui.css"')
    expect(body).toContain('<script src="/docs/swagger-ui-bundle.js"></script>')
    expect(body).toContain('<script src="/docs/swagger-init.js"></script>')
    expect(body).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/)
  })
  it('serves the bundled Swagger UI assets', async () => {
    for (const [path, type] of [
      ['/docs/swagger-ui.css', 'text/css'],
      ['/docs/swagger-ui-bundle.js', 'text/javascript'],
      ['/docs/swagger-init.js', 'text/javascript'],
    ] as const) {
      const response = await worker.fetch(new Request(`https://charts.test${path}`), docsEnv)
      expect(response.headers.get('content-type')).toBe(`${type}; charset=utf-8`)
      expect(response.headers.get('cache-control')).toContain('max-age=3600')
      const body = await response.text()
      expect(body.length).toBeGreaterThan(200)
      expect(body).not.toContain('/*__')
    }
  })
  it('renders the description this worker serves', async () => {
    const init = await (await worker.fetch(new Request('https://charts.test/docs/swagger-init.js'), docsEnv)).text()
    expect(init).toContain("url: '/openapi.yaml'")
    const bundle = await (await worker.fetch(new Request('https://charts.test/docs/swagger-ui-bundle.js'), docsEnv)).text()
    expect(bundle).toContain('SwaggerUIBundle')
    expect((await worker.fetch(new Request('https://charts.test/openapi.yaml'), docsEnv)).headers.get('content-type')).toContain('application/yaml')
  })
  it('supports HEAD and rejects other methods on the reference routes', async () => {
    const head = await worker.fetch(new Request('https://charts.test/docs', { method: 'HEAD' }), docsEnv)
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
    for (const path of ['/docs', '/docs/swagger-ui.css', '/docs/swagger-init.js']) {
      const post = await worker.fetch(new Request(`https://charts.test${path}`, { method: 'POST' }), docsEnv)
      expect(post.status).toBe(405)
      expect(post.headers.get('allow')).toBe('GET, HEAD')
    }
  })
})

describe('SVG Worker', () => {
  beforeEach(() => vi.mocked(caches.default.match).mockClear())
  it('returns a real, self-contained SVG with Unix timestamps converted', async () => {
    const response = await worker.fetch(new Request('https://charts.test/api/chart/owner/repo?metrics=downloads,rating,ratings'))
    const body = await response.text()
    expect(response.headers.get('content-type')).toContain('image/svg+xml')
    expect(response.headers.get('x-chart-status')).toBe('ok')
    expect(response.headers.get('cache-control')).toContain('s-maxage=1800')
    expect(body).toContain('>owner/repo</text>')
    expect(body).not.toContain('owner/repo ·')
    expect(body).toContain('Last updated: 2026-09-25 00:00:00 UTC')
    expect(body).toContain('最后更新：2026-09-25 00:00:00 UTC')
    expect(body).toContain('data-metric="downloads"')
    expect(body).toContain('data-lang="auto"')
    expect(body).toContain('systemLanguage=')
    expect(body).toContain('Downloads (L) 42')
    expect(body).toContain('下载量 (左轴) 42')
    expect(body).not.toContain('1970-')
    expect(body).not.toMatch(/<script|\shref\s*=/)
  })
  it('keeps an explicit language single-language', async () => {
    const response = await worker.fetch(new Request('https://charts.test/api/chart/owner/repo?lang=zh'))
    const body = await response.text()
    expect(body).toContain('data-lang="zh"')
    expect(body).toContain('下载量 (左轴) 42')
    expect(body).not.toContain('<switch>')
    expect(body).not.toContain('Downloads (L)')
  })
  it('serves a transparent SVG that still follows the reader', async () => {
    const response = await worker.fetch(new Request('https://charts.test/api/chart/owner/repo?theme=transparent'))
    const body = await response.text()
    expect(response.headers.get('x-chart-status')).toBe('ok')
    expect(body).not.toContain('<rect width="100%"')
    expect(body).not.toContain('data-halo')
    expect(body).toContain('@media (prefers-color-scheme:dark)')
  })
  it.each(['/api/chart/nope', '/api/chart/owner/repo?metrics=nope', '/api/chart/owner/repo?start=2020-01-01&end=2020-01-02'])(
    'returns visible SVG errors for %s',
    async (path) => {
      const response = await worker.fetch(new Request(`https://charts.test${path}`))
      expect(response.status).toBe(200)
      expect(response.headers.get('x-chart-status')).toBe('error')
      expect(response.headers.get('cache-control')).toContain('s-maxage=60')
      expect(await response.text()).toContain('<svg')
    },
  )
  it('localizes an omitted-language error inside the same SVG', async () => {
    const response = await worker.fetch(new Request('https://charts.test/api/chart/owner/repo?start=2020-01-01&end=2020-01-02'))
    const body = await response.text()
    expect(body).toContain('data-lang="auto"')
    expect(body).toContain('No history in this date range')
    expect(body).toContain('该时间范围内没有历史数据')
  })
  it('filters custom date ranges using UTC timestamps', async () => {
    // The range ends before the newest observation, so the update line must come
    // from the full history instead of the rendered slice.
    const response = await worker.fetch(new Request('https://charts.test/api/chart/owner/repo?metrics=downloads&start=2026-08-01&end=2026-09-10&lang=en'))
    const body = await response.text()
    expect(response.headers.get('x-chart-status')).toBe('ok')
    expect(body).toContain('data-endpoint="downloads"')
    expect(body).toContain('Last updated: 2026-09-25 00:00:00 UTC')
    expect(body).toContain('2026-08')
    // The excluded newest observation appears only in the update line.
    expect(body.match(/2026-09-25/g)).toHaveLength(1)
  })
  it('renders a start-only range through the newest observation', async () => {
    const response = await worker.fetch(new Request('https://charts.test/api/chart/owner/repo?metrics=downloads&start=2026-09-01&lang=en'))
    const body = await response.text()
    expect(response.headers.get('x-chart-status')).toBe('ok')
    expect(body).toContain('data-metric="downloads"')
    // The boundary baseline carries the earlier value to the requested start.
    expect(body).toContain('2026-09-01')
    expect(body).toContain('Last updated: 2026-09-25 00:00:00 UTC')
  })
  it('renders an end-only range from the first observation', async () => {
    const response = await worker.fetch(new Request('https://charts.test/api/chart/owner/repo?metrics=downloads&end=2026-09-10&lang=en'))
    const body = await response.text()
    expect(response.headers.get('x-chart-status')).toBe('ok')
    expect(body).toContain('data-endpoint="downloads"')
    expect(body).toContain('2026-08-26')
    // The excluded later observation appears only in the update line.
    expect(body.match(/2026-09-25/g)).toHaveLength(1)
  })
  it('reports a cache hit in X-Cache', async () => {
    const stored = new Response('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>', {
      headers: { 'content-type': 'image/svg+xml; charset=utf-8', 'x-chart-status': 'ok', 'x-cache': 'MISS' },
    })
    vi.mocked(caches.default.match).mockResolvedValueOnce(stored)
    const calls = vi.mocked(fetch).mock.calls.length
    const response = await worker.fetch(new Request('https://charts.test/api/chart/owner/repo?metrics=downloads&area=true'))
    expect(vi.mocked(fetch).mock.calls.length).toBe(calls)
    expect(response.headers.get('x-cache')).toBe('HIT')
    expect(response.headers.get('x-chart-status')).toBe('ok')
    expect(await response.text()).toContain('<svg')
  })
  it('stores a fallback copy for one day independently of the normal cache', async () => {
    await worker.fetch(new Request('https://charts.test/api/chart/owner/repo'))
    const puts = vi.mocked(caches.default.put).mock.calls.slice(-2)
    expect(puts.map(([request]) => (request as Request).url)).toEqual([
      'https://charts.test/api/chart/owner/repo',
      'https://charts.test/api/chart/owner/repo?_stale=1',
    ])
    expect(puts[0][1].headers.get('cache-control')).toContain('s-maxage=1800')
    expect(puts[1][1].headers.get('cache-control')).toContain('s-maxage=86400')
    expect(puts[1][1].headers.get('cdn-cache-control')).toBe('max-age=86400')
  })
  it('normalizes cache keys across query order, defaults, path casing, and trailing slashes', async () => {
    const entries = new Map<string, Response>()
    const originalPut = vi.mocked(caches.default.put).getMockImplementation()
    const originalMatch = vi.mocked(caches.default.match).getMockImplementation()
    try {
      vi.mocked(caches.default.put).mockImplementation(async (request, response) => {
        entries.set(request instanceof Request ? request.url : String(request), response.clone())
      })
      vi.mocked(caches.default.match).mockImplementation(async (request) => {
        const hit = entries.get(request instanceof Request ? request.url : String(request))
        return hit?.clone()
      })
      const first = await worker.fetch(new Request('https://charts.test/api/chart/owner/repo?area=true&theme=dark'))
      expect(first.headers.get('x-chart-status')).toBe('ok')
      expect(first.headers.get('x-cache')).toBe('MISS')
      const callsAfterFirst = vi.mocked(fetch).mock.calls.length
      const second = await worker.fetch(new Request('https://charts.test/api/chart/Owner/Repo/?theme=dark&width=800&metrics=downloads&area=true&title=true'))
      expect(second.headers.get('x-cache')).toBe('HIT')
      expect(vi.mocked(fetch).mock.calls.length).toBe(callsAfterFirst)
    } finally {
      if (originalPut) vi.mocked(caches.default.put).mockImplementation(originalPut)
      else vi.mocked(caches.default.put).mockResolvedValue(undefined)
      if (originalMatch) vi.mocked(caches.default.match).mockImplementation(originalMatch)
      else vi.mocked(caches.default.match).mockResolvedValue(undefined)
    }
  })
  it('serves the fallback after the normal cache expires during upstream failure', async () => {
    const entries = new Map<string, { response: Response; expiresAt: number }>()
    const implementation = vi.mocked(fetch).getMockImplementation()!
    vi.useFakeTimers().setSystemTime(new Date('2026-10-25T00:00:00Z'))
    try {
      vi.mocked(caches.default.put).mockImplementation(async (request, response) => {
        const maxAge = Number(/s-maxage=(\d+)/.exec(response.headers.get('cache-control'))?.[1])
        entries.set((request as Request).url, { response: response.clone(), expiresAt: Date.now() + maxAge * 1000 })
      })
      vi.mocked(caches.default.match).mockImplementation(async (request) => {
        const entry = request instanceof Request ? entries.get(request.url) : undefined
        return entry && entry.expiresAt > Date.now() ? entry.response.clone() : undefined
      })
      await worker.fetch(new Request('https://charts.test/api/chart/owner/repo'))
      vi.setSystemTime(Date.now() + 1801_000)
      vi.mocked(fetch).mockImplementation(async () => {
        throw new Error('offline')
      })
      const response = await worker.fetch(new Request('https://charts.test/api/chart/owner/repo'))
      expect(response.headers.get('x-chart-status')).toBe('stale')
      expect(response.headers.get('x-cache')).toBe('STALE')
      // The one-day copy it came from must not advertise that lifetime.
      expect(response.headers.get('cache-control')).toContain('s-maxage=60')
      expect(response.headers.get('cdn-cache-control')).toBe('max-age=60')
      expect(await response.text()).toContain('<svg')
    } finally {
      vi.useRealTimers()
      vi.mocked(caches.default.match).mockResolvedValue(undefined)
      vi.mocked(fetch).mockImplementation(implementation)
    }
  })
  it('returns an SVG for unsupported methods', async () => {
    const response = await worker.fetch(new Request('https://charts.test/api/chart/owner/repo', { method: 'POST' }))
    expect(response.headers.get('x-chart-status')).toBe('error')
    expect(await response.text()).toContain('Method not allowed')
  })
})

describe('PNG Worker', () => {
  const pngSignature = [0x89, 0x50, 0x4e, 0x47]
  const lastSvg = () => String(vi.mocked(svgToPng).mock.calls.at(-1)?.[0])
  beforeEach(() => vi.mocked(svgToPng).mockClear())

  it('rasterises an opaque light chart by default', async () => {
    const response = await worker.fetch(new Request('https://charts.test/api/png/chart/owner/repo?metrics=downloads,rating,ratings'))
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('x-chart-status')).toBe('ok')
    expect(response.headers.get('cache-control')).toContain('s-maxage=1800')
    const bytes = new Uint8Array(await response.arrayBuffer())
    expect([...bytes.slice(0, 4)]).toEqual(pngSignature)
    const svg = lastSvg()
    // The route still resolves the owner/repo pair for the title.
    expect(svg).toContain('>owner/repo</text>')
    // The card is painted into the raster, edge to edge, so an image viewer cannot
    // repaint the background; halos and rings stay because they belong to it.
    expect(svg).toContain('<rect width="100%" height="100%" fill="#ffffff"/>')
    expect(svg).toContain('data-halo')
    // A raster cannot follow the reader, so the language resolves to English and
    // the palette is fixed instead of shipped as CSS custom properties.
    expect(svg).not.toContain('<switch>')
    expect(svg).not.toContain('<style>')
    expect(svg).toContain('data-lang="en"')
    expect(svg).toContain('Downloads (L) 42')
    expect(svg).toContain('data-metric="downloads"')
  })

  it('keeps the alpha channel empty for theme=transparent', async () => {
    const response = await worker.fetch(new Request('https://charts.test/api/png/chart/owner/repo?theme=transparent&metrics=downloads,rating'))
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('x-chart-status')).toBe('ok')
    const svg = lastSvg()
    // No card, halos or background-coloured rings: the pixels stay transparent.
    expect(svg).not.toContain('<rect width="100%"')
    expect(svg).not.toContain('data-halo')
    expect(svg).not.toContain('#ffffff')
    expect(svg).not.toContain('<style>')
    expect(svg).toContain('data-metric="downloads"')
  })

  it('honours an explicit dark theme and Chinese language', async () => {
    const response = await worker.fetch(new Request('https://charts.test/api/png/chart/owner/repo?theme=dark&lang=zh'))
    expect(response.headers.get('content-type')).toBe('image/png')
    const svg = lastSvg()
    expect(svg).toContain('data-lang="zh"')
    expect(svg).toContain('下载量 (左轴) 42')
    expect(svg).toContain('fill="#0d1117"')
    expect(svg).toContain('fill="#9198a1"')
    expect(svg).not.toContain('<switch>')
  })

  it('rejects theme=auto on the PNG route', async () => {
    for (const lang of ['en', 'zh']) {
      const response = await worker.fetch(new Request(`https://charts.test/api/png/chart/owner/repo?theme=auto&lang=${lang}`))
      expect(response.headers.get('content-type')).toBe('image/png')
      expect(response.headers.get('x-chart-status')).toBe('error')
      const svg = lastSvg()
      expect(svg).toContain(lang === 'en' ? 'theme=light, theme=dark or theme=transparent' : 'theme=light、theme=dark 或 theme=transparent')
    }
  })

  it('answers PNG errors as PNG and falls back to SVG when rasterising fails', async () => {
    const invalid = await worker.fetch(new Request('https://charts.test/api/png/chart/owner'))
    expect(invalid.headers.get('content-type')).toBe('image/png')
    expect(invalid.headers.get('x-chart-status')).toBe('error')
    expect(invalid.headers.get('cache-control')).toContain('s-maxage=60')
    // The error card keeps its opaque background so the message stays readable.
    expect(lastSvg()).toContain('<rect width="100%"')
    expect(lastSvg()).toContain('Invalid chart URL')

    vi.mocked(svgToPng).mockRejectedValueOnce(new Error('no wasm'))
    const failed = await worker.fetch(new Request('https://charts.test/api/png/chart/nobody/nothing?lang=zh'))
    expect(failed.headers.get('content-type')).toContain('image/svg+xml')
    expect(failed.headers.get('x-chart-status')).toBe('error')
    expect(await failed.text()).toContain('未找到集市包')
  })

  it('does not serve the old /api/png/{owner}/{repo} path', async () => {
    const response = await worker.fetch(new Request('https://charts.test/api/png/owner/repo'))
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('x-chart-status')).toBe('error')
    expect(lastSvg()).toContain('Invalid chart URL')
  })
})

describe('Developer Profile Card Worker', () => {
  const lastSvg = () => String(vi.mocked(svgToPng).mock.calls.at(-1)?.[0])
  beforeEach(() => {
    vi.mocked(caches.default.match).mockClear()
    vi.mocked(svgToPng).mockClear()
  })

  it('renders a bilingual self-contained SVG developer card with inline GitHub avatar', async () => {
    const original = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      if (String(input) === 'https://github.com/owner.png?size=64') {
        return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), { headers: { 'Content-Type': 'image/png' } })
      }
      return original(input, init)
    })
    try {
      const response = await worker.fetch(new Request('https://charts.test/api/developer/owner'))
      const body = await response.text()
      expect(response.headers.get('content-type')).toContain('image/svg+xml')
      expect(response.headers.get('content-security-policy')).toContain('img-src data:')
      expect(response.headers.get('x-chart-status')).toBe('ok')
      expect(response.headers.get('cache-control')).toContain('s-maxage=1800')
      expect(body).toContain('data-kind="developer"')
      expect(body).toContain('data-lang="auto"')
      expect(body).toContain('data-avatar="true" href="data:image/png;base64,iVBORw=="')
      expect(body).toContain('Sample Plugin')
      expect(body).toContain('4.50')
      expect(body).toContain('Last updated: 2026-09-25 00:00:00 UTC')
      expect(body).toContain('最后更新：2026-09-25 00:00:00 UTC')
      expect(body).not.toMatch(/<script|\shref\s*=\s*"https?:/)
    } finally {
      vi.mocked(fetch).mockImplementation(original)
    }
  })

  it('skips fetching the GitHub avatar when hide=avatar is set', async () => {
    const callsBefore = vi.mocked(fetch).mock.calls.length
    const response = await worker.fetch(new Request('https://charts.test/api/developer/owner?hide=avatar&lang=en'))
    const body = await response.text()
    expect(response.headers.get('x-chart-status')).toBe('ok')
    expect(body).not.toContain('data-avatar="true"')
    const fetchedUrls = vi
      .mocked(fetch)
      .mock.calls.slice(callsBefore)
      .map(([input]) => String(input))
    expect(fetchedUrls.some((url) => url.includes('github.com/owner.png'))).toBe(false)
  })

  it('does not fetch a GitHub avatar for an unknown developer', async () => {
    const callsBefore = vi.mocked(fetch).mock.calls.length
    const response = await worker.fetch(new Request('https://charts.test/api/developer/nonexistent-user-xyz?lang=en'))
    expect(response.headers.get('x-chart-status')).toBe('error')
    expect(await response.text()).toContain('Developer not found')
    const fetchedUrls = vi
      .mocked(fetch)
      .mock.calls.slice(callsBefore)
      .map(([input]) => String(input))
    expect(fetchedUrls.some((url) => url.includes('github.com/nonexistent-user-xyz.png'))).toBe(false)
  })

  it('matches package display names to the requested card language', async () => {
    const original = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.includes('/apis/siyuan/version')) return Response.json({ bazaar: '0123456789abcdef' })
      if (url.endsWith('/bazaar@0123456789abcdef/stage/plugins.json')) {
        return Response.json({
          repos: [{ package: { name: 'sample', displayName: { default: 'English Sample', 'zh-CN': '中文示例插件' } } }],
        })
      }
      return original(input, init)
    })
    try {
      const en = await (await worker.fetch(new Request('https://charts.test/api/developer/owner?lang=en'))).text()
      expect(en).toContain('English Sample')
      expect(en).not.toContain('中文示例插件')

      const zh = await (await worker.fetch(new Request('https://charts.test/api/developer/owner?lang=zh'))).text()
      expect(zh).toContain('中文示例插件')
      expect(zh).not.toContain('English Sample')
    } finally {
      vi.mocked(fetch).mockImplementation(original)
    }
  })

  it('skips package icons by default and embeds them when icons=true', async () => {
    const original = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      if (String(input) === 'https://oss.b3logfile.com/package/owner/repo@1234567/icon.png') {
        return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), { headers: { 'Content-Type': 'image/png' } })
      }
      return original(input, init)
    })
    try {
      const callsBefore = vi.mocked(fetch).mock.calls.length
      const defaultCard = await (await worker.fetch(new Request('https://charts.test/api/developer/owner?lang=en'))).text()
      expect(defaultCard).not.toContain('data-package-icon=')
      const fetchedUrls = vi
        .mocked(fetch)
        .mock.calls.slice(callsBefore)
        .map(([input]) => String(input))
      expect(fetchedUrls.some((url) => url.includes('/icon.png'))).toBe(false)

      const withIcons = await (await worker.fetch(new Request('https://charts.test/api/developer/owner?lang=en&icons=true'))).text()
      expect(withIcons).toContain('data-package-icon="sample" href="data:image/png;base64,iVBORw=="')
    } finally {
      vi.mocked(fetch).mockImplementation(original)
    }
  })

  it('supports compact layout, custom name, theme=transparent and explicit language', async () => {
    const response = await worker.fetch(new Request('https://charts.test/api/developer/owner?layout=compact&name=My%20Profile&theme=transparent&lang=zh'))
    const body = await response.text()
    expect(response.headers.get('x-chart-status')).toBe('ok')
    expect(body).toContain('data-layout="compact"')
    expect(body).toContain('data-lang="zh"')
    expect(body).toContain('My Profile')
    expect(body).not.toContain('data-package=')
    expect(body).not.toContain('class="dev-card"')
  })

  it('renders PNG developer cards and rejects theme=auto', async () => {
    const ok = await worker.fetch(new Request('https://charts.test/api/png/developer/owner?theme=dark&lang=zh'))
    expect(ok.headers.get('content-type')).toBe('image/png')
    expect(ok.headers.get('x-chart-status')).toBe('ok')
    expect(lastSvg()).toContain('data-kind="developer"')
    expect(lastSvg()).toContain('fill="#0d1117"')
    expect(lastSvg()).toContain('data-lang="zh"')

    const bad = await worker.fetch(new Request('https://charts.test/api/png/developer/owner?theme=auto&lang=en'))
    expect(bad.headers.get('content-type')).toBe('image/png')
    expect(bad.headers.get('x-chart-status')).toBe('error')
    expect(lastSvg()).toContain('theme=light, theme=dark or theme=transparent')
  })

  it('returns localized error SVGs for unknown developers, empty type filters and bad params', async () => {
    for (const [path, en, zh] of [
      ['/api/developer/nobody', 'Developer not found', '未找到开发者'],
      ['/api/developer/owner?type=themes', 'No matching packages', '没有匹配的集市包'],
      ['/api/developer/owner?foo=1', 'Unknown parameter: foo', '未知参数：foo'],
      ['/api/developer/owner?layout=wide', 'Unknown layout', '未知布局'],
    ] as const) {
      const sep = path.includes('?') ? '&' : '?'
      const enRes = await worker.fetch(new Request(`https://charts.test${path}${sep}lang=en`))
      expect(enRes.headers.get('x-chart-status')).toBe('error')
      expect(await enRes.text()).toContain(en)
      const zhRes = await worker.fetch(new Request(`https://charts.test${path}${sep}lang=zh`))
      expect(zhRes.headers.get('x-chart-status')).toBe('error')
      expect(await zhRes.text()).toContain(zh)
    }
  })
})

describe('localized SVG errors', () => {
  const chart = (path: string, lang: string) => {
    const separator = path.includes('?') ? '&' : '?'
    return worker.fetch(new Request(`https://charts.test${path}${separator}lang=${lang}`))
  }
  it.each([
    ['/api/chart/owner', 'Invalid chart URL', '图表链接无效'],
    ['/api/chart/owner/repo?foo=1', 'Unknown parameter: foo', '未知参数：foo'],
    ['/api/chart/owner/repo?metrics=nope', 'Unknown metric', '未知指标'],
    ['/api/chart/owner/repo?theme=blue', 'Unknown theme', '未知主题'],
    ['/api/chart/owner/repo?range=7d', 'Unknown date range', '未知时间范围'],
    ['/api/chart/owner/repo?width=abc', 'Invalid width', '参数 width 无效'],
    ['/api/chart/owner/repo?height=1001', 'Invalid height', '参数 height 无效'],
    ['/api/chart/owner/repo?width=1&width=2', 'Invalid width', '参数 width 无效'],
    ['/api/chart/owner/repo?grid=maybe', 'Invalid grid', '参数 grid 无效'],
    ['/api/chart/owner/repo?start=2020-13-01', 'Invalid start', '参数 start 无效'],
    ['/api/chart/owner/repo?range=30d&start=2020-01-01', 'Conflicting date filters', '日期参数冲突'],
    ['/api/chart/owner/repo?start=2020-01-02&end=2020-01-01', 'Invalid date range', '日期范围无效'],
    ['/api/chart/owner/repo?start=2020-01-01&end=2020-01-02', 'No history in this date range', '该时间范围内没有历史数据'],
  ])('renders %s as %s or %s only', async (path, en, zh) => {
    const english = await (await chart(path, 'en')).text()
    expect(english).toContain('data-lang="en"')
    expect(english).toContain(en)
    expect(english).not.toMatch(/[\u4e00-\u9fff]/)
    expect(english).not.toContain('<switch>')
    expect(english).not.toContain('{{')

    const chinese = await (await chart(path, 'zh')).text()
    expect(chinese).toContain('data-lang="zh"')
    expect(chinese).toContain(zh)
    expect(chinese).not.toContain(en)
    expect(chinese).not.toContain('<switch>')
    expect(chinese).not.toContain('{{')
    expect(chinese).toMatch(/<desc id="error-hint">[^<]*[\u4e00-\u9fff]/)

    const auto = await (await chart(path, 'auto')).text()
    expect(auto).toContain('data-lang="auto"')
    expect(auto).toContain('<switch>')
    expect(auto).toContain(en)
    expect(auto).toContain(zh)
    expect(auto).toContain(`<title id="error-title">${en} / ${zh}</title>`)
    expect(auto).not.toContain('{{')
  })
  it('keeps both languages when the requested language is unknown', async () => {
    const response = await worker.fetch(new Request('https://charts.test/api/chart/owner/repo?lang=fr'))
    const body = await response.text()
    expect(response.headers.get('x-chart-status')).toBe('error')
    expect(body).toContain('Unknown language')
    expect(body).toContain('未知语言')
    expect(body).toContain('<switch>')
  })
  it('localizes a Chinese error hint with the dynamic detail', async () => {
    const chinese = await (await chart('/api/chart/nobody/nothing', 'zh')).text()
    expect(chinese).toContain('未找到集市包')
    expect(chinese).toContain('github.com/nobody/nothing')
    const english = await (await chart('/api/chart/nobody/nothing', 'en')).text()
    expect(english).toContain('No bazaar package matches github.com/nobody/nothing')
  })
  it('localizes an upstream failure and keeps the status code', async () => {
    const implementation = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation(async () => new Response('upstream down', { status: 503 }))
    try {
      const chinese = await (await chart('/api/chart/owner/repo', 'zh')).text()
      expect(chinese).toContain('数据源返回错误')
      expect(chinese).toContain('上游状态码 503')
      const english = await (await chart('/api/chart/owner/repo', 'en')).text()
      expect(english).toContain('Data source returned an error')
      expect(english).toContain('Upstream status: 503')
    } finally {
      vi.mocked(fetch).mockImplementation(implementation)
    }
  })
  it('shows an unsupported schema as a visible error instead of a chart', async () => {
    const implementation = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/summary.json')) return Response.json(summary)
      if (url.endsWith('/packages/sample.json')) return Response.json({ ...detail, schema: 2 })
      return new Response('not found', { status: 404 })
    })
    try {
      const response = await worker.fetch(new Request('https://charts.test/api/chart/owner/repo?lang=en'))
      expect(response.headers.get('x-chart-status')).toBe('error')
      const body = await response.text()
      expect(body).toContain('Unsupported upstream data format')
      expect(body).toContain('2')
      expect(body).not.toContain('data-metric=')
    } finally {
      vi.mocked(fetch).mockImplementation(implementation)
    }
  })
  it('localizes the hint for an unsupported method', async () => {
    for (const [lang, message, hint] of [
      ['en', 'Method not allowed', 'Use a GET request for this SVG endpoint.'],
      ['zh', '请求方法不允许', '请使用 GET 请求此 SVG 接口。'],
    ] as const) {
      const body = await (await worker.fetch(new Request(`https://charts.test/api/chart/owner/repo?lang=${lang}`, { method: 'POST' }))).text()
      expect(body).toContain(message)
      expect(body).toContain(hint)
    }
  })
})

describe('Structured JSON Data Worker', () => {
  beforeEach(() => vi.mocked(caches.default.match).mockClear())

  it('returns complete structured chart JSON with metadata, analytics, series and links', async () => {
    const response = await worker.fetch(new Request('https://charts.test/api/data/chart/owner/repo'))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8')
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(response.headers.get('x-chart-status')).toBe('ok')
    expect(response.headers.get('x-cache')).toBe('MISS')
    expect(response.headers.get('cache-control')).toContain('s-maxage=1800')
    expect(response.headers.get('x-fetched-at')).toBeTruthy()
    const body = (await response.json()) as Record<string, unknown>
    expect(body).toMatchObject({
      schema: 1,
      kind: 'chart',
      meta: { source: 'detail', stale: false, upstreamSchema: 1 },
      query: { owner: 'owner', repo: 'repo', metrics: ['downloads', 'rating', 'ratings'], range: 'all' },
      package: { name: 'sample', type: 'plugins', repo: 'owner/repo', repoUrl: 'https://github.com/owner/repo' },
      current: { downloads: 42, downloadDelta24h: 5, rating: { average: 4.5, count: 2, distribution: [0, 0, 0, 1, 1] }, ratingCountDelta24h: 1 },
      summary: { totalPoints: 2, observedPoints: 2, hasBoundaryBaseline: false },
    })
    expect((body.series as unknown[]).length).toBe(2)
  })

  it('returns complete structured developer JSON with category breakdown and localized metadata', async () => {
    const original = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.includes('/apis/siyuan/version')) return Response.json({ bazaar: '0123456789abcdef' })
      if (url.endsWith('/bazaar@0123456789abcdef/stage/plugins.json')) {
        return Response.json({
          repos: [
            {
              package: {
                name: 'sample',
                displayName: { default: 'English Sample', 'zh-CN': '中文示例插件' },
                description: { default: 'Sample English desc', 'zh-CN': '中文简介' },
              },
            },
          ],
        })
      }
      return original(input, init)
    })
    try {
      const response = await worker.fetch(new Request('https://charts.test/api/data/developer/owner?sort=downloads'))
      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8')
      expect(response.headers.get('x-chart-status')).toBe('ok')
      const body = (await response.json()) as {
        schema: number
        kind: string
        developer: { owner: string; avatarUrl: string }
        summary: { packageCount: number; totalDownloads: number; rating: { distribution: number[] } }
        categories: { counts: Record<string, number>; breakdown: unknown[] }
        packages: { displayNames: { en: string; zh: string }; descriptions: { en: string; zh: string } }[]
      }
      expect(body.schema).toBe(1)
      expect(body.kind).toBe('developer')
      expect(body.developer.owner).toBe('owner')
      expect(body.developer.avatarUrl).toBe('https://github.com/owner.png?size=128')
      expect(body.summary.packageCount).toBe(1)
      expect(body.summary.totalDownloads).toBe(42)
      expect(body.summary.rating.distribution).toEqual([0, 0, 0, 1, 1])
      expect(body.categories.counts.plugins).toBe(1)
      expect(body.categories.breakdown).toHaveLength(1)
      expect(body.packages[0]?.displayNames).toEqual({ en: 'English Sample', zh: '中文示例插件' })
      expect(body.packages[0]?.descriptions).toEqual({ en: 'Sample English desc', zh: '中文简介' })
    } finally {
      vi.mocked(fetch).mockImplementation(original)
    }
  })

  it('supports HEAD and OPTIONS CORS preflight, and rejects POST with 405 JSON', async () => {
    const head = await worker.fetch(new Request('https://charts.test/api/data/chart/owner/repo', { method: 'HEAD' }))
    expect(head.status).toBe(200)
    expect(head.headers.get('content-type')).toBe('application/json; charset=utf-8')
    expect(await head.text()).toBe('')

    const preflight = await worker.fetch(new Request('https://charts.test/api/data/developer/owner', { method: 'OPTIONS' }))
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-origin')).toBe('*')
    expect(preflight.headers.get('access-control-allow-methods')).toContain('GET')

    const post = await worker.fetch(new Request('https://charts.test/api/data/developer/owner?lang=zh', { method: 'POST' }))
    expect(post.status).toBe(405)
    expect(post.headers.get('allow')).toContain('GET')
    expect(post.headers.get('x-chart-status')).toBe('error')
    const errBody = (await post.json()) as { error: { code: string; status: number; message: string } }
    expect(errBody.error.code).toBe('dataMethodNotAllowed')
    expect(errBody.error.status).toBe(405)
    expect(errBody.error.message).toBe('请求方法不允许')
  })

  it('returns semantic 400 and 404 JSON errors for invalid parameters, unknown routes and missing resources', async () => {
    const cases = [
      ['/api/data/chart/owner', 404, 'invalidDataUrl'],
      ['/api/data/nope', 404, 'invalidDataUrl'],
      ['/api/data/chart/owner/repo?theme=dark', 400, 'unknownChartDataParameter'],
      ['/api/data/developer/owner?sort=invalid', 400, 'unknownSort'],
      ['/api/data/chart/nobody/nothing', 404, 'packageNotFound'],
      ['/api/data/developer/nobody', 404, 'developerNotFound'],
      ['/api/data/developer/owner?type=themes', 404, 'noPackagesInType'],
      ['/api/data/chart/owner/repo?start=2020-01-01&end=2020-01-02', 404, 'noHistoryInRange'],
    ] as const
    for (const [path, expectedStatus, expectedCode] of cases) {
      const response = await worker.fetch(new Request(`https://charts.test${path}`))
      expect(response.status, path).toBe(expectedStatus)
      expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8')
      expect(response.headers.get('x-chart-status')).toBe('error')
      const body = (await response.json()) as { schema: number; error: { code: string; status: number; localized: { en: unknown; zh: unknown } } }
      expect(body.schema).toBe(1)
      expect(body.error.code).toBe(expectedCode)
      expect(body.error.status).toBe(expectedStatus)
      expect(body.error.localized.en).toBeTruthy()
      expect(body.error.localized.zh).toBeTruthy()
    }
  })

  it('replays stale cached JSON on upstream outages but never masks 404 client errors', async () => {
    const entries = new Map<string, { response: Response; expiresAt: number }>()
    const implementation = vi.mocked(fetch).getMockImplementation()!
    vi.useFakeTimers().setSystemTime(new Date('2026-10-25T00:00:00Z'))
    try {
      vi.mocked(caches.default.put).mockImplementation(async (request, response) => {
        const maxAge = Number(/s-maxage=(\d+)/.exec(response.headers.get('cache-control'))?.[1])
        entries.set((request as Request).url, { response: response.clone(), expiresAt: Date.now() + maxAge * 1000 })
      })
      vi.mocked(caches.default.match).mockImplementation(async (request) => {
        const entry = request instanceof Request ? entries.get(request.url) : undefined
        return entry && entry.expiresAt > Date.now() ? entry.response.clone() : undefined
      })
      const fresh = await worker.fetch(new Request('https://charts.test/api/data/developer/owner'))
      expect(fresh.status).toBe(200)
      expect(fresh.headers.get('x-cache')).toBe('MISS')

      // Cache HIT within TTL.
      const hit = await worker.fetch(new Request('https://charts.test/api/data/developer/owner'))
      expect(hit.status).toBe(200)
      expect(hit.headers.get('x-cache')).toBe('HIT')

      // Advance past 30m TTL and fail upstream -> replays 24h stale JSON.
      vi.setSystemTime(Date.now() + 1801_000)
      vi.mocked(fetch).mockImplementation(async () => {
        throw new Error('offline')
      })
      const stale = await worker.fetch(new Request('https://charts.test/api/data/developer/owner'))
      expect(stale.status).toBe(200)
      expect(stale.headers.get('x-chart-status')).toBe('stale')
      expect(stale.headers.get('x-cache')).toBe('STALE')
      expect(((await stale.json()) as { kind: string }).kind).toBe('developer')

      // If upstream returns 200 with an empty package list, 404 developerNotFound must NOT replay stale data.
      vi.mocked(fetch).mockImplementation(async () => Response.json({ schema: 1, packages: [] }))
      const missing = await worker.fetch(new Request('https://charts.test/api/data/developer/owner'))
      expect(missing.status).toBe(404)
      expect(((await missing.json()) as { error: { code: string } }).error.code).toBe('developerNotFound')
    } finally {
      vi.useRealTimers()
      vi.mocked(caches.default.match).mockResolvedValue(undefined)
      vi.mocked(fetch).mockImplementation(implementation)
    }
  })

  it('returns 502 on upstream HTTP error when no stale cache is available', async () => {
    const implementation = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation(async () => new Response('down', { status: 503 }))
    try {
      const response = await worker.fetch(new Request('https://charts.test/api/data/chart/owner/repo'))
      expect(response.status).toBe(502)
      const body = (await response.json()) as { error: { code: string; params: { status: number } } }
      expect(body.error.code).toBe('dataSourceError')
      expect(body.error.params).toEqual({ status: 503 })
    } finally {
      vi.mocked(fetch).mockImplementation(implementation)
    }
  })

  it('never replays stale cache for unsupportedSchema and short-caches 404 errors', async () => {
    const entries = new Map<string, { response: Response; expiresAt: number }>()
    const implementation = vi.mocked(fetch).getMockImplementation()!
    vi.useFakeTimers().setSystemTime(new Date('2026-10-25T00:00:00Z'))
    try {
      vi.mocked(caches.default.put).mockImplementation(async (request, response) => {
        const maxAge = Number(/s-maxage=(\d+)/.exec(response.headers.get('cache-control'))?.[1])
        entries.set((request as Request).url, { response: response.clone(), expiresAt: Date.now() + maxAge * 1000 })
      })
      vi.mocked(caches.default.match).mockImplementation(async (request) => {
        const entry = request instanceof Request ? entries.get(request.url) : undefined
        return entry && entry.expiresAt > Date.now() ? entry.response.clone() : undefined
      })

      // Warm cache and 24h stale copy for both SVG and JSON routes.
      await worker.fetch(new Request('https://charts.test/api/chart/owner/repo'))
      await worker.fetch(new Request('https://charts.test/api/data/chart/owner/repo'))

      // Advance past 30m TTL and bump upstream schema to 2 -> must NOT serve stale cache.
      vi.setSystemTime(Date.now() + 1801_000)
      vi.mocked(fetch).mockImplementation(async () => Response.json({ ...summary, schema: 2 }))
      const svgRes = await worker.fetch(new Request('https://charts.test/api/chart/owner/repo?lang=en'))
      expect(svgRes.headers.get('x-chart-status')).toBe('error')
      expect(await svgRes.text()).toContain('Unsupported upstream data format')

      const jsonRes = await worker.fetch(new Request('https://charts.test/api/data/chart/owner/repo'))
      expect(jsonRes.status).toBe(502)
      expect(((await jsonRes.json()) as { error: { code: string } }).error.code).toBe('unsupportedSchema')

      // 404 responses are cached in caches.default for 60s without touching _stale=1.
      vi.mocked(fetch).mockImplementation(implementation)
      const firstMiss = await worker.fetch(new Request('https://charts.test/api/data/developer/nobody'))
      expect(firstMiss.status).toBe(404)
      expect(firstMiss.headers.get('x-cache')).toBe('MISS')
      expect(entries.has('https://charts.test/api/data/developer/nobody')).toBe(true)
      expect(entries.has('https://charts.test/api/data/developer/nobody?_stale=1')).toBe(false)

      const cached404 = await worker.fetch(new Request('https://charts.test/api/data/developer/nobody'))
      expect(cached404.status).toBe(404)
      expect(cached404.headers.get('x-cache')).toBe('HIT')
    } finally {
      vi.useRealTimers()
      vi.mocked(caches.default.match).mockResolvedValue(undefined)
      vi.mocked(fetch).mockImplementation(implementation)
    }
  })
})
