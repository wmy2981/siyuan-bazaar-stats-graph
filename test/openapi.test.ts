/**
 * The OpenAPI description has to parse and has to describe exactly what the
 * endpoints accept; these tests fail when either side drifts.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import {
  chartDataQueryParameters,
  developerDataQueryParameters,
  developerQueryParameters,
  parseChartDataOptions,
  parseDeveloperDataOptions,
  parseDeveloperOptions,
  parseOptions,
  queryParameters,
} from '../src/options'

const text = readFileSync(new URL('../src/openapi.yaml', import.meta.url), 'utf8')
const spec = parse(text)

/** Every $ref in the document, resolved against the document itself. */
function resolve(ref: string): unknown {
  expect(ref.startsWith('#/')).toBe(true)
  return ref
    .slice(2)
    .split('/')
    .reduce<Record<string, unknown> | undefined>((node, key) => node?.[key] as Record<string, unknown>, spec)
}

/** A parameter as the document defines it, after following its $ref. */
interface Parameter {
  name: string
  in: string
  required?: boolean
  example?: string
  schema: Record<string, unknown>
}

/** Follow a parameter's $ref; the shared components are the only source of definitions. */
function parameter(entry: { $ref?: string; name?: string }): Parameter {
  return entry.$ref ? (resolve(entry.$ref) as Parameter) : (entry as Parameter)
}

const chartOperations = {
  svg: spec.paths['/api/chart/{owner}/{repo}'].get,
  png: spec.paths['/api/png/chart/{owner}/{repo}'].get,
}
const developerOperations = {
  svg: spec.paths['/api/developer/{owner}'].get,
  png: spec.paths['/api/png/developer/{owner}'].get,
}
const dataOperations = {
  chart: spec.paths['/api/data/chart/{owner}/{repo}'].get,
  developer: spec.paths['/api/data/developer/{owner}'].get,
}
const imageOperations = { ...chartOperations, devSvg: developerOperations.svg, devPng: developerOperations.png }
const operations = { ...imageOperations, dataChart: dataOperations.chart, dataDeveloper: dataOperations.developer }

describe('OpenAPI document', () => {
  it('parses as OpenAPI 3.1 with a title, version and production server', () => {
    expect(spec.openapi).toMatch(/^3\.1\.\d+$/)
    expect(spec.info.title).toBeTruthy()
    expect(spec.info.version).toBe('1.0.0')
    expect(spec.servers.map((server: { url: string }) => server.url)).toContain('https://siyuan-bazaar-stats-graph.sr1.cc.cd')
  })

  it('describes all chart, developer card and structured data endpoints with their media types', () => {
    expect(Object.keys(spec.paths)).toEqual([
      '/api/chart/{owner}/{repo}',
      '/api/png/chart/{owner}/{repo}',
      '/api/developer/{owner}',
      '/api/png/developer/{owner}',
      '/api/data/chart/{owner}/{repo}',
      '/api/data/developer/{owner}',
    ])
    expect(chartOperations.svg.operationId).toBe('renderSvgChart')
    expect(chartOperations.png.operationId).toBe('renderPngChart')
    expect(developerOperations.svg.operationId).toBe('renderSvgDeveloperCard')
    expect(developerOperations.png.operationId).toBe('renderPngDeveloperCard')
    expect(dataOperations.chart.operationId).toBe('getChartData')
    expect(dataOperations.developer.operationId).toBe('getDeveloperData')
    expect(Object.keys(chartOperations.svg.responses['200'].content)).toEqual(['image/svg+xml'])
    expect(Object.keys(chartOperations.png.responses['200'].content)).toEqual(['image/png'])
    expect(Object.keys(developerOperations.svg.responses['200'].content)).toEqual(['image/svg+xml'])
    expect(Object.keys(developerOperations.png.responses['200'].content)).toEqual(['image/png'])
    expect(Object.keys(dataOperations.chart.responses['200'].content)).toEqual(['application/json'])
    expect(Object.keys(dataOperations.developer.responses['200'].content)).toEqual(['application/json'])
    // The image endpoints answer 200 for errors too, so no error status is documented.
    for (const op of Object.values(imageOperations) as { responses: Record<string, unknown> }[]) {
      expect(Object.keys(op.responses)).toEqual(['200'])
    }
    // The structured JSON data endpoints return semantic REST HTTP error codes.
    for (const op of Object.values(dataOperations) as { responses: Record<string, unknown> }[]) {
      expect(Object.keys(op.responses)).toEqual(['200', '400', '404', '405', '502', '503'])
    }
  })

  it('documents the status and cache headers the worker sends', () => {
    const headers = spec.components.headers
    expect(Object.keys(headers).sort()).toEqual([
      'Access-Control-Allow-Origin',
      'CDN-Cache-Control',
      'Cache-Control',
      'X-Cache',
      'X-Chart-Status',
      'X-Data-Stale',
      'X-Fetched-At',
    ])
    expect(headers['X-Chart-Status'].schema.enum).toEqual(['ok', 'error', 'stale'])
    expect(headers['X-Cache'].schema.enum).toEqual(['MISS', 'HIT', 'STALE'])
    for (const operation of Object.values(operations) as { responses: Record<string, { headers: Record<string, unknown> }> }[]) {
      expect(Object.keys(operation.responses['200'].headers).sort()).toEqual(Object.keys(headers).sort())
    }
  })

  it('resolves every $ref inside the document', () => {
    const refs = [...text.matchAll(/\$ref: '([^']+)'/g)].map((match) => match[1]!)
    expect(refs.length).toBeGreaterThan(0)
    for (const ref of refs) expect(resolve(ref)).toBeDefined()
  })

  it('documents exactly the query parameters the endpoints accept', () => {
    for (const operation of Object.values(chartOperations) as { parameters: { $ref?: string; name?: string }[] }[]) {
      const documented = operation.parameters
        .map(parameter)
        .filter((entry) => entry.in === 'query')
        .map((entry) => entry.name)
      expect(documented.sort()).toEqual([...queryParameters].sort())
    }
    for (const operation of Object.values(developerOperations) as { parameters: { $ref?: string; name?: string }[] }[]) {
      const documented = operation.parameters
        .map(parameter)
        .filter((entry) => entry.in === 'query')
        .map((entry) => entry.name)
      expect(documented.sort()).toEqual([...developerQueryParameters].sort())
    }
    expect(
      dataOperations.chart.parameters
        .map(parameter)
        .filter((entry: Parameter) => entry.in === 'query')
        .map((entry: Parameter) => entry.name)
        .sort(),
    ).toEqual([...chartDataQueryParameters].sort())
    expect(
      dataOperations.developer.parameters
        .map(parameter)
        .filter((entry: Parameter) => entry.in === 'query')
        .map((entry: Parameter) => entry.name)
        .sort(),
    ).toEqual([...developerDataQueryParameters].sort())
    expect(
      dataOperations.chart.parameters
        .map(parameter)
        .filter((entry: Parameter) => entry.in === 'path')
        .map((entry: Parameter) => entry.name),
    ).toEqual(['owner', 'repo'])
    expect(
      dataOperations.developer.parameters
        .map(parameter)
        .filter((entry: Parameter) => entry.in === 'path')
        .map((entry: Parameter) => entry.name),
    ).toEqual(['owner'])
    expect(
      chartOperations.svg.parameters
        .map(parameter)
        .filter((entry) => entry.in === 'path')
        .map((entry) => entry.name),
    ).toEqual(['owner', 'repo'])
    expect(
      chartOperations.png.parameters
        .map(parameter)
        .filter((entry) => entry.in === 'path')
        .map((entry) => entry.name),
    ).toEqual(['owner', 'repo'])
    expect(
      developerOperations.svg.parameters
        .map(parameter)
        .filter((entry) => entry.in === 'path')
        .map((entry) => entry.name),
    ).toEqual(['owner'])
    expect(
      developerOperations.png.parameters
        .map(parameter)
        .filter((entry) => entry.in === 'path')
        .map((entry) => entry.name),
    ).toEqual(['owner'])
  })

  it('accepts every documented parameter with a value taken from the description', () => {
    const samples: Record<(typeof queryParameters)[number], string> = {
      metrics: 'downloads,rating',
      theme: 'light',
      lang: 'zh',
      width: '640',
      height: '320',
      title: 'false',
      legend: 'false',
      grid: 'false',
      area: 'true',
      updated: 'false',
      range: '30d',
      start: '2026-08-01',
      end: '2026-09-01',
    }
    for (const name of queryParameters) {
      const url = new URL(`https://charts.test/api/chart/owner/repo?${name}=${samples[name]}`)
      expect(() => parseOptions(url)).not.toThrow()
      expect(() => parseOptions(url, true)).not.toThrow()
    }
    const devSamples: Record<(typeof developerQueryParameters)[number], string> = {
      layout: 'compact',
      type: 'plugins,themes',
      limit: '3',
      hide: 'delta',
      name: 'Sample',
      icons: 'true',
      theme: 'light',
      lang: 'zh',
      width: '540',
      height: '320',
      title: 'false',
      updated: 'false',
    }
    for (const name of developerQueryParameters) {
      const url = new URL(`https://charts.test/api/developer/owner?${name}=${devSamples[name]}`)
      expect(() => parseDeveloperOptions(url)).not.toThrow()
      expect(() => parseDeveloperOptions(url, true)).not.toThrow()
    }
    const chartDataSamples: Record<(typeof chartDataQueryParameters)[number], string> = {
      metrics: 'downloads,rating',
      range: '30d',
      start: '2026-08-01',
      end: '2026-09-01',
      lang: 'zh',
    }
    for (const name of chartDataQueryParameters) {
      const url = new URL(`https://charts.test/api/data/chart/owner/repo?${name}=${chartDataSamples[name]}`)
      expect(() => parseChartDataOptions(url)).not.toThrow()
    }
    const devDataSamples: Record<(typeof developerDataQueryParameters)[number], string> = {
      type: 'plugins,themes',
      sort: 'rating',
      limit: '20',
      lang: 'zh',
    }
    for (const name of developerDataQueryParameters) {
      const url = new URL(`https://charts.test/api/data/developer/owner?${name}=${devDataSamples[name]}`)
      expect(() => parseDeveloperDataOptions(url)).not.toThrow()
    }
  })

  it('matches the enum, range and default values the parser enforces', () => {
    const byName = (operation: { parameters: { $ref?: string; name?: string }[] }, name: string) =>
      operation.parameters.map(parameter).find((entry) => entry.name === name)!.schema
    expect(byName(operations.svg, 'theme').enum).toEqual(['light', 'dark', 'auto', 'transparent'])
    expect(byName(operations.png, 'theme').enum).toEqual(['light', 'dark', 'transparent'])
    expect(byName(operations.svg, 'theme').default).toBe('auto')
    expect(byName(operations.png, 'theme').default).toBe('light')
    expect(byName(operations.svg, 'lang').enum).toEqual(['en', 'zh', 'auto'])
    expect(byName(operations.svg, 'metrics').default).toBe('downloads')
    expect(byName(operations.svg, 'range').enum).toEqual(['30d', '90d', '1y', 'all'])
    for (const [name, min, max, fallback] of [
      ['width', 320, 1600, 800],
      ['height', 200, 1000, 400],
    ] as const) {
      expect(byName(operations.svg, name)).toMatchObject({ type: 'integer', minimum: min, maximum: max, default: fallback })
    }
    for (const [name, fallback] of [
      ['title', true],
      ['legend', true],
      ['grid', true],
      ['area', false],
      ['updated', true],
    ] as const) {
      expect(byName(operations.svg, name)).toMatchObject({ type: 'boolean', default: fallback })
    }
  })

  it('marks only the path parameters as required', () => {
    for (const operation of Object.values(operations) as { parameters: { $ref?: string; name?: string }[] }[]) {
      for (const entry of operation.parameters.map(parameter)) {
        expect({ name: entry.name, required: entry.required ?? false }).toEqual({ name: entry.name, required: entry.in === 'path' })
      }
    }
  })

  it('applies the documented defaults to a bare request', () => {
    const documented = (name: string) => operations.svg.parameters.map(parameter).find((entry: Parameter) => entry.name === name)!.schema.default
    const bare = parseOptions(new URL('https://charts.test/api/chart/owner/repo'))
    expect(bare.metrics).toEqual([documented('metrics')])
    expect(bare.theme).toBe(documented('theme'))
    expect(bare.lang).toBe(documented('lang'))
    expect([bare.width, bare.height]).toEqual([documented('width'), documented('height')])
    expect([bare.title, bare.legend, bare.grid, bare.area, bare.updated]).toEqual([
      documented('title'),
      documented('legend'),
      documented('grid'),
      documented('area'),
      documented('updated'),
    ])
    // `range=all` covers the whole history, so a bare request carries no date bounds.
    expect(documented('range')).toBe('all')
    expect([bare.start, bare.end]).toEqual([undefined, undefined])
    expect(parseOptions(new URL('https://charts.test/api/png/chart/owner/repo'), true).theme).toBe(
      operations.png.parameters.map(parameter).find((entry: Parameter) => entry.name === 'theme')!.schema.default,
    )
  })

  it('answers a request built only from the documented defaults', () => {
    for (const [path, png] of [
      ['/api/chart/{owner}/{repo}', false],
      ['/api/png/chart/{owner}/{repo}', true],
    ] as const) {
      const params: Parameter[] = spec.paths[path].get.parameters.map(parameter)
      const example = (name: string) => params.find((entry) => entry.name === name)!.example!
      // Swagger UI prefills a query parameter with its example, else with its default, and
      // sends what is shown, so those values have to be accepted together.
      const query = params
        .filter((entry) => entry.in === 'query')
        .map((entry) => [entry.name, entry.schema.default ?? entry.example] as const)
        .filter(([, value]) => value !== undefined)
        .map(([name, value]) => `${name}=${value}`)
        .join('&')
      const route = path.replace('{owner}', example('owner')).replace('{repo}', example('repo'))
      // parseOptions is the gate both routes run, so a throw here is the error card a reader would see.
      expect(() => parseOptions(new URL(`https://charts.test${route}?${query}`), png)).not.toThrow()
      // A window that ends before it starts would be rejected as well.
      expect(example('start') <= example('end')).toBe(true)
    }
    for (const [path, png] of [
      ['/api/developer/{owner}', false],
      ['/api/png/developer/{owner}', true],
    ] as const) {
      const params: Parameter[] = spec.paths[path].get.parameters.map(parameter)
      const example = (name: string) => params.find((entry) => entry.name === name)!.example!
      const query = params
        .filter((entry) => entry.in === 'query')
        .map((entry) => [entry.name, entry.schema.default ?? entry.example] as const)
        .filter(([, value]) => value !== undefined)
        .map(([name, value]) => `${name}=${value}`)
        .join('&')
      const route = path.replace('{owner}', example('owner'))
      expect(() => parseDeveloperOptions(new URL(`https://charts.test${route}?${query}`), png)).not.toThrow()
    }
    {
      const params: Parameter[] = spec.paths['/api/data/chart/{owner}/{repo}'].get.parameters.map(parameter)
      const example = (name: string) => params.find((entry) => entry.name === name)!.example!
      const query = params
        .filter((entry) => entry.in === 'query')
        .map((entry) => [entry.name, entry.schema.default ?? entry.example] as const)
        .filter(([, value]) => value !== undefined)
        .map(([name, value]) => `${name}=${value}`)
        .join('&')
      const route = `/api/data/chart/${example('owner')}/${example('repo')}`
      expect(() => parseChartDataOptions(new URL(`https://charts.test${route}?${query}`))).not.toThrow()
    }
    {
      const params: Parameter[] = spec.paths['/api/data/developer/{owner}'].get.parameters.map(parameter)
      const example = (name: string) => params.find((entry) => entry.name === name)!.example!
      const query = params
        .filter((entry) => entry.in === 'query')
        .map((entry) => [entry.name, entry.schema.default ?? entry.example] as const)
        .filter(([, value]) => value !== undefined)
        .map(([name, value]) => `${name}=${value}`)
        .join('&')
      const route = `/api/data/developer/${example('owner')}`
      expect(() => parseDeveloperDataOptions(new URL(`https://charts.test${route}?${query}`))).not.toThrow()
    }
  })
})
