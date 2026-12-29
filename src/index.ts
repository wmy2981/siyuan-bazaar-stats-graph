/**
 * Worker entry point: serves the chart builder at /, SVG charts at
 * /api/chart/{owner}/{repo}, PNG charts at /api/png/chart/{owner}/{repo},
 * developer profile cards at /api/developer/{owner} and /api/png/developer/{owner},
 * structured JSON data at /api/data/chart/{owner}/{repo} and /api/data/developer/{owner},
 * the OpenAPI description at /openapi.yaml and its Swagger UI at /docs.
 * SVG routes always answer expected errors with SVG; PNG routes answer with
 * a rasterised error chart; JSON data routes answer with semantic REST status codes.
 */
import { waitUntil } from 'cloudflare:workers'
import { renderAutoErrorChart, renderChart, renderErrorChart, type ChartOptions } from './chart'
import demoHtml from './demo/demo.html?raw'
import demoScript from './demo/demo.js?raw'
import demoStyles from './demo/demo.css?raw'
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
  packageKey,
  setCacheScheduler,
} from './data'
import { renderDeveloperCard, type DeveloperCardOptions } from './developer'
import docsHtml from './docs/swagger.html?raw'
import docsScript from './docs/swagger.js?raw'
import type { ResolvedLanguage } from './fonts'
import { localizeError } from './i18n'
import openapiSpec from './openapi.yaml?raw'
import {
  canonicalChartDataUrl,
  canonicalChartUrl,
  canonicalDeveloperDataUrl,
  canonicalDeveloperUrl,
  parseChartDataOptions,
  parseDeveloperDataOptions,
  parseDeveloperOptions,
  parseOptions,
  sliceHistory,
} from './options'
import { svgToPng } from './png'
import { buildChartData, buildDeveloperData, buildErrorData, isCacheableError, isUpstreamError } from './structured'

setCacheScheduler(waitUntil)

/** Bindings supplied by Cloudflare Workers (optional in unit tests that do not exercise static assets). */
export interface WorkerEnv {
  ASSETS?: { fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> }
  SIYUAN_VERSION?: string
}

/** Owner and repo path shapes shared by all API routes; mirrors GitHub's slug rules. */
const ownerSlug = '([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))'
const repoSlug = '([A-Za-z0-9_.-]{1,100})'
const svgRoute = new RegExp(`^/api/chart/${ownerSlug}/${repoSlug}/?$`)
const pngRoute = new RegExp(`^/api/png/chart/${ownerSlug}/${repoSlug}/?$`)
const developerSvgRoute = new RegExp(`^/api/developer/${ownerSlug}/?$`)
const developerPngRoute = new RegExp(`^/api/png/developer/${ownerSlug}/?$`)
const chartDataRoute = new RegExp(`^/api/data/chart/${ownerSlug}/${repoSlug}/?$`)
const developerDataRoute = new RegExp(`^/api/data/developer/${ownerSlug}/?$`)
/** Charts and cards are inert images; only inline data URIs (for avatars) are allowed. */
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
  'Access-Control-Allow-Origin': '*',
}
/** Structured JSON endpoints are CORS-open data responses. */
const DATA_SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Origin': '*',
}
/** The builder needs inline style and script plus Cloudflare's analytics beacon. */
const DEMO_SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy':
    "default-src 'none'; img-src 'self' data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline' https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
}
/** Inline the stylesheet and script so the page is a single cacheable response. */
const demoPage = demoHtml.replace('/*__STYLE__*/', () => demoStyles).replace('/*__SCRIPT__*/', () => demoScript)
/**
 * Swagger UI runs from this origin only, so no third party has to be trusted.
 * `connect-src` also names the production host because "Try it out" follows the
 * server selected in the reference, which is production even when /docs is
 * previewed locally.
 */
const DOCS_SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' https://siyuan-bazaar-stats-graph.sr1.cc.cd; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
}
/** Small Swagger UI bootstrap script served directly from the Worker. */
const docsAssets: Record<string, { body: string; type: string }> = {
  '/docs/swagger-init.js': { body: docsScript, type: 'text/javascript; charset=utf-8' },
}
/** Large Swagger UI files staged from swagger-ui-dist into Cloudflare Static Assets at build time. */
const staticDocsAssets: Record<string, string> = {
  '/docs/swagger-ui.css': 'text/css; charset=utf-8',
  '/docs/swagger-ui-bundle.js': 'text/javascript; charset=utf-8',
}

/**
 * Shared cache and status headers for SVG and PNG responses.
 *
 * Success and failure both carry Cache-Control for the edge (30 minutes for a
 * chart, one minute for an error) plus Cloudflare's CDN-Cache-Control, and the
 * cache state is reported in X-Cache.
 */
function imageHeaders(type: string, error: boolean, cache: string): Record<string, string> {
  const maxAge = error ? 60 : 1800
  return {
    ...SECURITY,
    'Content-Type': type,
    'Cache-Control': `public, max-age=60, s-maxage=${maxAge}`,
    'CDN-Cache-Control': `max-age=${maxAge}`,
    'X-Chart-Status': error ? 'error' : 'ok',
    'X-Cache': cache,
    Vary: 'Accept-Encoding',
  }
}

function svg(body: string, status = 200, error = false, cache = 'MISS'): Response {
  return new Response(body, { status, headers: imageHeaders('image/svg+xml; charset=utf-8', error, cache) })
}

/** PNG twin of svg(): identical cache and status header semantics. */
function png(body: Uint8Array, status = 200, error = false, cache = 'MISS'): Response {
  return new Response(body as BodyInit, { status, headers: imageHeaders('image/png', error, cache) })
}

/** Structured JSON data response with the shared edge cache and status contract. */
function jsonData(body: unknown, status = 200, error = false, cache = 'MISS', head = false, extraHeaders: Record<string, string> = {}): Response {
  const maxAge = error ? 60 : 1800
  return new Response(head ? null : JSON.stringify(body), {
    status,
    headers: {
      ...DATA_SECURITY,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=60, s-maxage=${maxAge}`,
      'CDN-Cache-Control': `max-age=${maxAge}`,
      'X-Chart-Status': error ? 'error' : 'ok',
      'X-Cache': cache,
      Vary: 'Accept-Encoding',
      ...extraHeaders,
    },
  })
}

/** Format a ChartError as a REST JSON error response with semantic HTTP status. */
function jsonError(url: URL, error: ChartError, head = false, extraHeaders: Record<string, string> = {}): Response {
  const { status, body } = buildErrorData(error, url.searchParams.get('lang'))
  return jsonData(body, status, true, 'MISS', head, extraHeaders)
}

/** A stored copy carries the X-Cache it was written with, so restamp it on the way out. */
function cacheHit(response: Response, head = false): Response {
  const hit = new Response(head ? null : response.body, response)
  hit.headers.set('X-Cache', 'HIT')
  return hit
}

/** Handle structured JSON data endpoints under /api/data/*. */
async function handleDataRequest(request: Request, url: URL, env?: WorkerEnv): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...DATA_SECURITY,
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Max-Age': '86400',
      },
    })
  }
  const isHead = request.method === 'HEAD'
  if (request.method !== 'GET' && !isHead) {
    return jsonError(url, new ChartError('dataMethodNotAllowed'), false, { Allow: 'GET, HEAD, OPTIONS' })
  }
  const chartMatch = chartDataRoute.exec(url.pathname)
  const devMatch = chartMatch ? null : developerDataRoute.exec(url.pathname)
  if (!chartMatch && !devMatch) {
    return jsonError(url, new ChartError('invalidDataUrl'), isHead)
  }

  let chartOptions: ReturnType<typeof parseChartDataOptions> | undefined
  let devOptions: ReturnType<typeof parseDeveloperDataOptions> | undefined
  try {
    if (chartMatch) chartOptions = parseChartDataOptions(url)
    else devOptions = parseDeveloperDataOptions(url)
  } catch (cause) {
    const error = cause instanceof ChartError ? cause : new ChartError('renderFailed')
    return jsonError(url, error, isHead)
  }

  const canonicalUrl =
    chartMatch && chartOptions
      ? canonicalChartDataUrl(url.origin, chartMatch[1]!, chartMatch[2]!, chartOptions, url)
      : canonicalDeveloperDataUrl(url.origin, devMatch![1]!, devOptions!)
  const cacheKey = new Request(canonicalUrl, { method: 'GET' })
  const staleUrl = new URL(canonicalUrl)
  staleUrl.searchParams.set('_stale', '1')
  const staleKey = new Request(staleUrl.toString(), { method: 'GET' })

  const cached = await caches.default.match(cacheKey)
  if (cached) return cacheHit(cached, isHead)

  try {
    const fetchedAt = new Date().toISOString()
    let payload: unknown
    let dataStale = false
    if (chartMatch && chartOptions) {
      const pkg = await loadPackageData(`${chartMatch[1]}/${chartMatch[2]}`)
      const localized = pkg.type ? (await loadLocalizedMeta([pkg], env?.SIYUAN_VERSION)).get(packageKey(pkg)) : undefined
      payload = buildChartData(pkg, chartOptions, url.origin, canonicalUrl, fetchedAt, localized)
      dataStale = pkg.stale
    } else if (devMatch && devOptions) {
      const dev = await loadDeveloperData(devMatch[1]!, devOptions.types)
      const localized = await loadLocalizedMeta(dev.packages, env?.SIYUAN_VERSION)
      payload = buildDeveloperData(dev, devOptions, url.origin, canonicalUrl, fetchedAt, localized)
    }
    const response = jsonData(payload, 200, false, 'MISS', false, {
      'X-Fetched-At': fetchedAt,
      ...(dataStale ? { 'X-Data-Stale': 'true' } : {}),
    })
    const staleCopy = response.clone()
    staleCopy.headers.set('Cache-Control', 'public, max-age=60, s-maxage=86400')
    staleCopy.headers.set('CDN-Cache-Control', 'max-age=86400')
    waitUntil(caches.default.put(cacheKey, response.clone()))
    waitUntil(caches.default.put(staleKey, staleCopy))
    return isHead ? new Response(null, response) : response
  } catch (cause) {
    const error = cause instanceof ChartError ? cause : new ChartError('renderFailed')
    if (isUpstreamError(error.code)) {
      const previous = await caches.default.match(staleKey)
      const fetchedAt = previous ? Date.parse(previous.headers.get('X-Fetched-At') || '') : NaN
      if (previous && Date.now() - fetchedAt < 86_400_000) {
        const stale = new Response(isHead ? null : previous.body, previous)
        stale.headers.set('X-Chart-Status', 'stale')
        stale.headers.set('X-Cache', 'STALE')
        stale.headers.set('Cache-Control', 'public, max-age=60, s-maxage=60')
        stale.headers.set('CDN-Cache-Control', 'max-age=60')
        return stale
      }
    }
    if (!(cause instanceof ChartError)) console.error('Structured data generation failed', cause)
    const errResponse = jsonError(url, error, false)
    if (isCacheableError(error.code)) waitUntil(caches.default.put(cacheKey, errResponse.clone()))
    return isHead ? new Response(null, errResponse) : errResponse
  }
}

/** Builder page; HEAD still answers with the same headers and no body. */
function demo(request: Request): Response {
  return new Response(request.method === 'HEAD' ? null : demoPage, {
    headers: { ...DEMO_SECURITY, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300', Vary: 'Accept-Encoding' },
  })
}

/**
 * Static documents and pages: the OpenAPI description, the API reference and its
 * assets. They answer GET and HEAD only, and share one cacheable response shape.
 */
function document(request: Request, type: string, body: string, security: Record<string, string> = {}, maxAge = 300): Response {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
  return new Response(request.method === 'HEAD' ? null : body, {
    headers: { 'X-Content-Type-Options': 'nosniff', ...security, 'Content-Type': type, 'Cache-Control': `public, max-age=${maxAge}`, Vary: 'Accept-Encoding' },
  })
}

/** Errors render in the reader's language, or in both when lang=auto. */
function errorChart(url: URL, error: ChartError): string {
  const lang = url.searchParams.get('lang')
  const en = localizeError(error.code, error.values, 'en')
  const zh = localizeError(error.code, error.values, 'zh')
  if (lang === 'en') return renderErrorChart(en.message, en.hint, 'error', 'en')
  if (lang === 'zh') return renderErrorChart(zh.message, zh.hint, 'error', 'zh')
  return renderAutoErrorChart(en.message, en.hint, zh.message, zh.hint)
}

/**
 * PNG error surface: the single-language error chart, rasterised.
 *
 * Unlike a successful chart the error card keeps its opaque light background so
 * the message stays readable on any page colour. If the rasteriser itself is
 * what failed, fall back to the SVG error chart: a visible SVG beats a broken
 * image, and the status headers stay honest.
 */
async function pngError(url: URL, error: ChartError): Promise<Response> {
  const lang: ResolvedLanguage = url.searchParams.get('lang') === 'zh' ? 'zh' : 'en'
  const text = localizeError(error.code, error.values, lang)
  const chart = renderErrorChart(text.message, text.hint, 'error', lang, true)
  try {
    return png(await svgToPng(chart, lang), 200, true)
  } catch (cause) {
    console.error('PNG error chart failed; serving the SVG error chart', cause)
    return svg(chart, 200, true)
  }
}

/** Serve a static Swagger UI file from Cloudflare Static Assets with the shared /docs CSP and cache contract. */
async function staticDocsAsset(request: Request, url: URL, type: string, env?: WorkerEnv): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
  if (!env?.ASSETS) return new Response('Not found', { status: 404 })
  const assetResponse = await env.ASSETS.fetch(new Request(url.toString(), { method: request.method }))
  if (!assetResponse.ok) return assetResponse
  const headers = new Headers(assetResponse.headers)
  headers.set('Content-Type', type)
  headers.set('Cache-Control', 'public, max-age=3600')
  headers.set('Vary', 'Accept-Encoding')
  for (const [key, value] of Object.entries(DOCS_SECURITY)) headers.set(key, value)
  return new Response(request.method === 'HEAD' ? null : assetResponse.body, { status: assetResponse.status, headers })
}

export default {
  async fetch(request: Request, env?: WorkerEnv): Promise<Response> {
    const url = new URL(request.url)
    /** PNG paths answer rasterised errors; every other path keeps the SVG contract. */
    const isPng = url.pathname.startsWith('/api/png/')
    // The OpenAPI description documents the chart API and is a plain static document.
    if (url.pathname === '/openapi.yaml') return document(request, 'application/yaml; charset=utf-8', openapiSpec)
    // The API reference is a page over that description plus its Swagger UI assets.
    if (url.pathname === '/docs' || url.pathname === '/docs/') return document(request, 'text/html; charset=utf-8', docsHtml, DOCS_SECURITY)
    const staticAssetType = staticDocsAssets[url.pathname]
    if (staticAssetType) return staticDocsAsset(request, url, staticAssetType, env)
    const asset = docsAssets[url.pathname]
    // Assets are rebuilt on every deploy, so they are cached for an hour only.
    if (asset) return document(request, asset.type, asset.body, DOCS_SECURITY, 3600)
    // Structured JSON data routes answer with semantic REST status codes.
    if (url.pathname === '/api/data' || url.pathname.startsWith('/api/data/')) return handleDataRequest(request, url, env)
    const isHead = request.method === 'HEAD'
    // Only GET and HEAD are meaningful; anything else renders a visible error.
    if (request.method !== 'GET' && !isHead) {
      return isPng ? pngError(url, new ChartError('methodNotAllowed')) : svg(errorChart(url, new ChartError('methodNotAllowed')), 200, true)
    }
    if (url.pathname === '/' || url.pathname === '/index.html') return demo(request)
    if (url.pathname === '/favicon.ico') return new Response(null, { status: 204 })
    if (url.pathname === '/robots.txt')
      return new Response(isHead ? null : 'User-agent: *\nAllow: /\n', {
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
      })
    // Unknown paths still return an image so an embed fails visibly instead of
    // blank: SVG for chart/card paths, a rasterised error for PNG ones.
    const chartMatch = (isPng ? pngRoute : svgRoute).exec(url.pathname)
    const devMatch = chartMatch ? null : (isPng ? developerPngRoute : developerSvgRoute).exec(url.pathname)
    if (!chartMatch && !devMatch) {
      const errRes = isPng ? await pngError(url, new ChartError('invalidChartUrl')) : svg(errorChart(url, new ChartError('invalidChartUrl')), 200, true)
      return isHead ? new Response(null, errRes) : errRes
    }
    let chartOptions: ReturnType<typeof parseOptions> | undefined
    let devOptions: ReturnType<typeof parseDeveloperOptions> | undefined
    try {
      if (chartMatch) chartOptions = parseOptions(url, isPng)
      else devOptions = parseDeveloperOptions(url, isPng)
    } catch (cause) {
      const error = cause instanceof ChartError ? cause : new ChartError('renderFailed')
      const errRes = isPng ? await pngError(url, error) : svg(errorChart(url, error), 200, true)
      return isHead ? new Response(null, errRes) : errRes
    }
    const canonicalUrl =
      chartMatch && chartOptions
        ? canonicalChartUrl(url.origin, isPng, chartMatch[1]!, chartMatch[2]!, chartOptions, url)
        : canonicalDeveloperUrl(url.origin, isPng, devMatch![1]!, devOptions!)
    const cacheKey = new Request(canonicalUrl, { method: 'GET' })
    const staleUrl = new URL(canonicalUrl)
    staleUrl.searchParams.set('_stale', '1')
    const staleKey = new Request(staleUrl.toString(), { method: 'GET' })
    try {
      let response: Response
      if (chartMatch && chartOptions) {
        const cached = await caches.default.match(cacheKey)
        if (cached) return cacheHit(cached, isHead)
        const pkg = await loadPackage(`${chartMatch[1]}/${chartMatch[2]}`)
        const history = sliceHistory(
          pkg.history,
          chartOptions.start === undefined ? undefined : chartOptions.start * 1000,
          chartOptions.end === undefined ? undefined : chartOptions.end * 1000,
        )
        if (!history.length) throw new ChartError('noHistoryInRange')
        // The last-updated line uses the full upstream history, not the sliced
        // range being rendered and not the time this chart was generated.
        const lastUpdated = pkg.history.reduce((latest, point) => (Number.isFinite(point.t) && point.t > latest ? point.t : latest), Number.NEGATIVE_INFINITY)
        // A PNG is frozen at render time, so it cannot follow the reader the way
        // the auto SVG does: `lang=auto` resolves to English, and the theme — which
        // parseOptions() already limited to light, dark or transparent — becomes a
        // fixed palette, with the background card dropped only for transparent. A
        // fixed card is square, so an image viewer has no corner pixel to tint.
        const lang: ResolvedLanguage = chartOptions.lang === 'zh' ? 'zh' : 'en'
        const renderOptions: ChartOptions = isPng
          ? {
              ...chartOptions,
              lang,
              theme: chartOptions.theme === 'dark' ? 'dark' : 'light',
              transparent: chartOptions.theme === 'transparent',
              squareCard: true,
            }
          : chartOptions
        const chart = renderChart(history, { ...renderOptions, lastUpdated: Number.isFinite(lastUpdated) ? lastUpdated : undefined })
        response = isPng ? png(await svgToPng(chart, lang)) : svg(chart)
        if (pkg.stale) response.headers.set('X-Data-Stale', 'true')
      } else if (devMatch && devOptions) {
        const cached = await caches.default.match(cacheKey)
        if (cached) return cacheHit(cached, isHead)
        const profile = await loadDeveloper(devMatch[1]!, devOptions.types)
        const needAvatar = devOptions.title !== false && !devOptions.hide.includes('avatar')
        const needTopList = devOptions.layout === 'full' && !devOptions.hide.includes('packages') && profile.packages.length > 0
        const topPackages = needTopList ? profile.packages.slice(0, devOptions.limit) : []
        const needIcons = needTopList && devOptions.icons === true
        const [avatar, localizedNames, packageIcons] = await Promise.all([
          needAvatar ? loadAvatar(profile.owner) : Promise.resolve(undefined),
          needTopList ? loadLocalizedNames(topPackages, env?.SIYUAN_VERSION) : Promise.resolve(undefined),
          needIcons ? loadPackageIcons(topPackages, { png: isPng }) : Promise.resolve(undefined),
        ])
        const enriched = {
          ...profile,
          ...(avatar ? { avatar } : {}),
          ...(localizedNames || packageIcons
            ? {
                packages: profile.packages.map((pkg) => {
                  const key = packageKey(pkg)
                  const displayNames = localizedNames?.get(key)
                  const icon = packageIcons?.get(key)
                  return displayNames || icon ? { ...pkg, ...(displayNames ? { displayNames } : {}), ...(icon ? { icon } : {}) } : pkg
                }),
              }
            : {}),
        }
        const lang: ResolvedLanguage = devOptions.lang === 'zh' ? 'zh' : 'en'
        const renderOptions: DeveloperCardOptions = isPng
          ? {
              ...devOptions,
              lang,
              theme: devOptions.theme === 'dark' ? 'dark' : 'light',
              transparent: devOptions.theme === 'transparent',
              squareCard: true,
            }
          : devOptions
        const card = renderDeveloperCard(enriched, renderOptions)
        response = isPng ? png(await svgToPng(card, lang)) : svg(card)
      } else {
        throw new ChartError('invalidChartUrl')
      }
      response.headers.set('X-Fetched-At', new Date().toISOString())
      const staleCopy = response.clone()
      staleCopy.headers.set('Cache-Control', 'public, max-age=60, s-maxage=86400')
      staleCopy.headers.set('CDN-Cache-Control', 'max-age=86400')
      waitUntil(caches.default.put(cacheKey, response.clone()))
      waitUntil(caches.default.put(staleKey, staleCopy))
      return isHead ? new Response(null, response) : response
    } catch (cause) {
      const error = cause instanceof ChartError ? cause : new ChartError('renderFailed')
      // Serve the 24h stale copy only for transient upstream outages (never schema bumps or local faults).
      if (isUpstreamError(error.code)) {
        const previous = await caches.default.match(staleKey)
        const fetchedAt = previous ? Date.parse(previous.headers.get('X-Fetched-At') || '') : NaN
        if (previous && Date.now() - fetchedAt < 86_400_000) {
          const stale = new Response(isHead ? null : previous.body, previous)
          stale.headers.set('X-Chart-Status', 'stale')
          stale.headers.set('X-Cache', 'STALE')
          stale.headers.set('Cache-Control', 'public, max-age=60, s-maxage=60')
          // The stored copy carries a one-day edge lifetime, which must not leak out:
          // a replayed stale chart is as short-lived as an error card.
          stale.headers.set('CDN-Cache-Control', 'max-age=60')
          return stale
        }
      }
      if (!(cause instanceof ChartError)) console.error('Chart generation failed', cause)
      const errRes = isPng ? await pngError(url, error) : svg(errorChart(url, error), 200, true)
      if (isCacheableError(error.code)) waitUntil(caches.default.put(cacheKey, errRes.clone()))
      return isHead ? new Response(null, errRes) : errRes
    }
  },
} satisfies ExportedHandler<WorkerEnv>
