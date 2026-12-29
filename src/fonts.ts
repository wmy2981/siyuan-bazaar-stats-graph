/**
 * Runtime fonts for the PNG rasteriser (src/png.ts).
 *
 * resvg runs with no system fonts inside a Worker, and a fontless render
 * silently drops every <text> element. Fonts are therefore fetched from Google
 * Fonts on first use and kept in the Cache API, so no font binary is committed
 * to this repository and only the first request per edge location pays for it.
 *
 * The subset is derived from the SVG itself: the css2 `text=` parameter returns
 * a TrueType file containing exactly the glyphs the document draws, which keeps
 * a Chinese chart at a few kilobytes instead of the ~10 MB full face. The bare
 * `Mozilla/5.0` user agent is what makes css2 answer with TrueType instead of
 * the unicode-range-split woff2 subsets that resvg cannot read as one buffer.
 *
 * If a fetch fails the loader returns the buffers it did get, possibly none, and
 * the caller still renders: the chart degrades to a textless image rather than
 * an error.
 */
import type { ChartLanguage } from './chart'
import { readBytesWithLimit, scheduleCachePut } from './data'

/** A language with auto already resolved; PNG output is always single-language. */
export type ResolvedLanguage = Exclude<ChartLanguage, 'auto'>

/** One family per language; both cover the Latin text the chart also draws. */
const FAMILIES: Record<ResolvedLanguage, string> = { en: 'Noto Sans', zh: 'Noto Sans SC' }
/** Weights the SVG uses: 400 body, 600 headings, 700 the error badge. */
const WEIGHTS = '400;600;700'
/** This legacy user agent is what makes css2 answer with TrueType files. */
const TTF_USER_AGENT = 'Mozilla/5.0'
/** Font files are immutable once published, so the cached copy can live a year. */
const FONT_CACHE_CONTROL = 'public, max-age=31536000, immutable'
/** Cap on Google Fonts CSS stylesheet responses. */
const MAX_FONT_CSS_BYTES = 64 * 1024
/** Cap on one TrueType subset binary so an unexpected full font never exhausts Worker memory. */
const MAX_FONT_BYTES = 2 * 1024 * 1024

/** Shared Latin + chart punctuation subset so pure-Latin Noto Sans requests reuse one edge cache entry. */
const LATIN_BASE_SUBSET = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~·—…★'

/** Decode named and numeric XML character references inside <text> nodes so font subsetting sees drawn glyphs. */
function decodeXml(value: string): string {
  return value
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&#39;', "'")
    .replace(/&#(\d+);/g, (raw, code: string) => {
      const cp = Number(code)
      return Number.isInteger(cp) && cp >= 0x20 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : raw
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (raw, hex: string) => {
      const cp = parseInt(hex, 16)
      return Number.isInteger(cp) && cp >= 0x20 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : raw
    })
    .replaceAll('&amp;', '&')
}

/** Characters the document actually draws (including nested <tspan> children), which is what the subset needs. */
function drawnText(svg: string): string {
  const characters = new Set<string>()
  for (const match of svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)) {
    const inner = match[1]!.replace(/<[^>]+>/g, '')
    for (const character of decodeXml(inner)) {
      if ((character.codePointAt(0) ?? 0) > 0x1f) characters.add(character)
    }
  }
  return [...characters].sort().join('')
}

/** Non-Latin CJK characters that Noto Sans alone cannot render (for example package display names). */
const CJK_GLYPHS = /[\u3000-\u9fff\uf900-\ufaff\uff00-\uffef]/

/**
 * Fetch bytes through the Cache API with a hard streaming byte limit.
 *
 * Every failure mode — a cache error, a network error, a non-200 or an
 * oversized body — resolves to null rather than throwing, because a font is an
 * enhancement to the raster, not a precondition for answering the request.
 */
async function cachedBytes(url: string, maxBytes: number, headers?: Record<string, string>): Promise<Uint8Array | null> {
  if (typeof caches !== 'undefined') {
    try {
      const hit = await caches.default.match(url)
      if (hit) {
        const cached = await readBytesWithLimit(hit, maxBytes)
        if (cached) return cached
      }
    } catch {
      /* fall through to the network */
    }
  }
  let response: Response
  try {
    response = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) })
  } catch {
    return null
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    return null
  }
  const bytes = await readBytesWithLimit(response, maxBytes)
  if (!bytes) return null
  scheduleCachePut(
    url,
    new Response(bytes.slice(), {
      headers: { 'Content-Type': response.headers.get('content-type') ?? 'application/octet-stream', 'Cache-Control': FONT_CACHE_CONTROL },
    }),
  )
  return bytes
}

/** Extract the TrueType URLs from a css2 answer, in declaration order, de-duplicated. */
function fontUrls(css: string): string[] {
  return [...new Set([...css.matchAll(/url\((https:[^)]+)\)\s*format\('truetype'\)/g)].map((match) => match[1]))]
}

/**
 * Load the font buffers for one document.
 *
 * The returned family name is the one resvg must resolve `sans-serif` to, so the
 * SVG's system font stack lands on the face that was actually downloaded.
 */
export async function loadFonts(svg: string, lang: ResolvedLanguage): Promise<{ buffers: Uint8Array[]; family: string }> {
  const raw = drawnText(svg)
  const family = lang === 'zh' || CJK_GLYPHS.test(raw) ? FAMILIES.zh : FAMILIES[lang]
  // Pure-Latin Noto Sans subsets are tiny even with full printable ASCII, so unioning
  // with a fixed base set lets different English charts and custom names share one
  // Google Fonts CSS and TrueType cache entry instead of fragmenting per glyph set.
  const subset = family === FAMILIES.en ? [...new Set([...LATIN_BASE_SUBSET, ...raw])].sort().join('') : raw
  const text = encodeURIComponent(subset)
  const stylesheet = `https://fonts.googleapis.com/css2?family=${family.replaceAll(' ', '+')}:wght@${WEIGHTS}&text=${text}`
  const cssBytes = await cachedBytes(stylesheet, MAX_FONT_CSS_BYTES, { 'User-Agent': TTF_USER_AGENT })
  if (!cssBytes) {
    console.error('Font stylesheet unavailable', stylesheet)
    return { buffers: [], family }
  }
  const urls = fontUrls(new TextDecoder().decode(cssBytes))
  const loaded = await Promise.all(
    urls.map(async (url) => {
      const font = await cachedBytes(url, MAX_FONT_BYTES)
      if (!font) console.error('Font file unavailable', url)
      return font
    }),
  )
  return { buffers: loaded.filter((font): font is Uint8Array => font !== null), family }
}
