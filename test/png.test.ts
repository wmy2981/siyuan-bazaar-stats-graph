/** Font subsetting for the PNG rasteriser: the CSS request and its failure modes. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('caches', { default: { match: vi.fn(async () => undefined), put: vi.fn(async () => undefined) } })
const { loadFonts } = await import('../src/fonts')

const css = (url: string) => `@font-face { font-family: 'Noto Sans SC'; font-weight: 400; src: url(${url}) format('truetype'); }`

describe('PNG fonts', () => {
  beforeEach(() => {
    vi.mocked(caches.default.match).mockClear()
    vi.mocked(caches.default.put).mockClear()
  })

  it('requests one TrueType subset of the drawn characters', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('fonts.googleapis.com')) return new Response(css('https://fonts.gstatic.com/s/subset.ttf'))
      return new Response(new Uint8Array([1, 2, 3]))
    })
    try {
      const { buffers, family } = await loadFonts('<svg><text x="1">下载量 42</text><rect fill="#fff"/></svg>', 'zh')
      expect(family).toBe('Noto Sans SC')
      expect(buffers).toHaveLength(1)
      expect([...buffers[0]]).toEqual([1, 2, 3])
      const stylesheet = new URL(String(fetchMock.mock.calls[0][0]))
      expect(stylesheet.hostname).toBe('fonts.googleapis.com')
      expect(stylesheet.searchParams.get('family')).toBe('Noto Sans SC:wght@400;600;700')
      expect(stylesheet.searchParams.get('text')).toBe(' 24下载量')
      // The stylesheet is fetched with the user agent that yields TrueType.
      expect(fetchMock.mock.calls[0][1]).toMatchObject({ headers: { 'User-Agent': 'Mozilla/5.0' } })
      // The font file and the stylesheet are both cached for the edge.
      expect(vi.mocked(caches.default.put).mock.calls.map(([request]) => String(request))).toEqual([
        'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;600;700&text=%20' + encodeURIComponent('24下载量'),
        'https://fonts.gstatic.com/s/subset.ttf',
      ])
    } finally {
      fetchMock.mockRestore()
    }
  })

  it('uses the Latin family for English documents', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(css('https://fonts.gstatic.com/s/latin.ttf')))
    try {
      const { family } = await loadFonts('<svg><text>Downloads 42</text></svg>', 'en')
      expect(family).toBe('Noto Sans')
      expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get('family')).toBe('Noto Sans:wght@400;600;700')
    } finally {
      fetchMock.mockRestore()
    }
  })

  it('switches to Noto Sans SC when an English document draws CJK characters', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(css('https://fonts.gstatic.com/s/cjk.ttf')))
    try {
      const { family } = await loadFonts('<svg><text>Downloads 一些设置 &amp; More</text></svg>', 'en')
      expect(family).toBe('Noto Sans SC')
      const stylesheet = new URL(String(fetchMock.mock.calls[0][0]))
      expect(stylesheet.searchParams.get('family')).toBe('Noto Sans SC:wght@400;600;700')
      expect(stylesheet.searchParams.get('text')).toContain('&')
      expect(stylesheet.searchParams.get('text')).toContain('些')
    } finally {
      fetchMock.mockRestore()
    }
  })

  it('still renders when the font service is unreachable', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      throw new Error('offline')
    })
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await expect(loadFonts('<svg><text>Downloads</text></svg>', 'en')).resolves.toEqual({ buffers: [], family: 'Noto Sans' })
      expect(error).toHaveBeenCalled()
    } finally {
      fetchMock.mockRestore()
      error.mockRestore()
    }
  })

  it('downloads multiple font weights in parallel', async () => {
    const multiCss = [
      "@font-face { font-family: 'Noto Sans'; font-weight: 400; src: url(https://fonts.gstatic.com/s/w400.ttf) format('truetype'); }",
      "@font-face { font-family: 'Noto Sans'; font-weight: 600; src: url(https://fonts.gstatic.com/s/w600.ttf) format('truetype'); }",
      "@font-face { font-family: 'Noto Sans'; font-weight: 700; src: url(https://fonts.gstatic.com/s/w700.ttf) format('truetype'); }",
    ].join('\n')
    let inFlight = 0
    let maxInFlight = 0
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('fonts.googleapis.com')) return new Response(multiCss)
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 15))
      inFlight--
      return new Response(new Uint8Array([1, 2]))
    })
    try {
      const { buffers } = await loadFonts('<svg><text>Hello</text></svg>', 'en')
      expect(buffers).toHaveLength(3)
      expect(maxInFlight).toBe(3)
    } finally {
      fetchMock.mockRestore()
    }
  })

  it('extracts nested tspan text and numeric XML entities and reuses one Latin font URL', async () => {
    const urls: string[] = []
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      urls.push(url)
      if (url.includes('fonts.googleapis.com')) return new Response(css('https://fonts.gstatic.com/s/sub.ttf'))
      return new Response(new Uint8Array([1, 2]))
    })
    try {
      await loadFonts('<svg><text>Alpha <tspan>Beta</tspan></text></svg>', 'en')
      await loadFonts('<svg><text>Gamma 123</text></svg>', 'en')
      const cssUrls = urls.filter((u) => u.includes('fonts.googleapis.com'))
      expect(cssUrls).toHaveLength(2)
      expect(cssUrls[0]).toBe(cssUrls[1])

      urls.length = 0
      const { family } = await loadFonts('<svg><text><tspan>&#x4e2d;&#25991;</tspan></text></svg>', 'en')
      expect(family).toBe('Noto Sans SC')
      const zhStylesheet = new URL(urls.find((u) => u.includes('fonts.googleapis.com'))!)
      expect(zhStylesheet.searchParams.get('text')).toBe('中文')
    } finally {
      fetchMock.mockRestore()
    }
  })
})

describe('PNG rasteriser recovery', () => {
  it('retries WASM initialization after a transient failure', async () => {
    vi.resetModules()
    let attempts = 0
    const free = vi.fn()
    vi.doMock('@resvg/resvg-wasm', () => ({
      initWasm: vi.fn(async () => {
        attempts++
        if (attempts === 1) throw new Error('transient wasm init error')
      }),
      Resvg: class {
        render() {
          return { asPng: () => new Uint8Array([0x89, 0x50, 0x4e, 0x47]), free }
        }
        free() {
          free()
        }
      },
    }))
    vi.doMock('@resvg/resvg-wasm/index_bg.wasm', () => ({ default: new Uint8Array([0, 97, 115, 109]) }))
    vi.doMock('../src/fonts', () => ({ loadFonts: vi.fn(async () => ({ buffers: [new Uint8Array([1])], family: 'Noto Sans' })) }))
    try {
      const { svgToPng } = await import('../src/png')
      await expect(svgToPng('<svg/>', 'en')).rejects.toThrow('transient wasm init error')
      const bytes = await svgToPng('<svg/>', 'en')
      expect([...bytes]).toEqual([0x89, 0x50, 0x4e, 0x47])
      expect(attempts).toBe(2)
    } finally {
      vi.doUnmock('@resvg/resvg-wasm')
      vi.doUnmock('@resvg/resvg-wasm/index_bg.wasm')
      vi.doUnmock('../src/fonts')
    }
  })
})
