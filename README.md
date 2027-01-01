# SiYuan Bazaar Stats Graph

English | [简体中文](./README.zh-CN.md)

Static SVG trend charts and developer profile cards for [SiYuan Note](https://github.com/siyuan-note/siyuan) bazaar packages, powered by Cloudflare Workers and the public history from [TCOTC/siyuan-bazaar-stats](https://github.com/TCOTC/siyuan-bazaar-stats).

_Example chart using live data:_

![Live chart for wmy2981/ai-title-siyuan](https://siyuan-bazaar-stats-graph.sr1.cc.cd/api/chart/wmy2981/ai-title-siyuan?metrics=downloads&range=90d&area=true&lang=en)

_Example developer profile card:_

![Developer profile card for wmy2981](https://siyuan-bazaar-stats-graph.sr1.cc.cd/api/developer/wmy2981?limit=5&lang=en)

## Chart builder

Open the [interactive chart builder](https://siyuan-bazaar-stats-graph.sr1.cc.cd/) to build either a package trend chart or a developer profile card, preview the SVG live, and copy the image URL, HTML tag or README Markdown. Cards and charts default to `lang=auto`, so embeds follow each reader's browser language.

## Embed in a README

```md
![Package trends](https://siyuan-bazaar-stats-graph.sr1.cc.cd/api/chart/OWNER/REPO?metrics=downloads,rating,ratings&range=90d)
![Developer profile](https://siyuan-bazaar-stats-graph.sr1.cc.cd/api/developer/OWNER)
```

Replace `OWNER/REPO` with the package's GitHub repository, or `OWNER` with the developer's GitHub username; the service resolves packages through the published stats summary, falling back to the official bazaar catalog for package charts. No API key is required. Production base URL: `https://siyuan-bazaar-stats-graph.sr1.cc.cd`.

## Endpoint

```text
GET /api/chart/{owner}/{repo}
GET /api/png/chart/{owner}/{repo}
GET /api/developer/{owner}
GET /api/png/developer/{owner}
GET /api/data/chart/{owner}/{repo}
GET /api/data/developer/{owner}
```

`/api/chart/{owner}/{repo}` always answers with a self-contained `image/svg+xml` document, including input and upstream errors, so failures stay visible instead of becoming a broken image in a GitHub README. Successful charts are cached for 30 minutes, error charts for one minute. During an upstream outage the latest successful chart may be served for up to 24 hours with `X-Chart-Status: stale` and `X-Cache: STALE`; otherwise `X-Chart-Status` is `ok` or `error`.

`/api/png/chart/{owner}/{repo}` returns the same chart as a PNG, for pipelines that cannot render SVG or CSS variables. A raster is frozen at render time, so `theme` must name a fixed look: `light`, `dark` or `transparent`, defaulting to `light`; `theme=auto` is rejected because a PNG has no reader left to follow. The light and dark cards are painted into the raster itself, so an image viewer cannot repaint the background, while `theme=transparent` leaves the alpha channel empty. `lang=auto` resolves to English, and an explicit `lang=zh` still applies. Glyph subsets of Noto Sans / Noto Sans SC (SIL OFL 1.1) are fetched from Google Fonts on the first request per edge location; if that fetch fails the PNG still renders, without text. Error cards keep a light background so the message stays readable. Parameters, caching and status headers match the SVG route.

### Parameters

| Parameter      | Values                                                                                              | Default                             |
| -------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `metrics`      | Comma-separated `downloads`, `rating`, `ratings`                                                    | `downloads`                         |
| `range`        | `30d`, `90d`, `1y`, `all`                                                                           | `all`                               |
| `start`, `end` | UTC dates, `YYYY-MM-DD`; pass either or both, instead of `range`                                    | —                                   |
| `theme`        | `light`, `dark`, `auto`, `transparent`; PNG charts take the first two and `transparent`, not `auto` | `auto`, or `light` on the PNG route |
| `width`        | Integer from 320 to 1600                                                                            | `800`                               |
| `height`       | Integer from 200 to 1000                                                                            | `400`                               |
| `title`        | `true`, `false`                                                                                     | `true`                              |
| `legend`       | `true`, `false`                                                                                     | `true`                              |
| `grid`         | `true`, `false`                                                                                     | `true`                              |
| `area`         | `true`, `false`; fill below downloads                                                               | `false`                             |
| `updated`      | `true`, `false`; show the upstream update time                                                      | `true`                              |
| `lang`         | `en`, `zh`, `auto`                                                                                  | `auto`                              |

Passing only `start` loads from that date to the newest observation; only `end` loads everything up to that date, covering the whole UTC day; both load that range.

`theme=auto` and `lang=auto` ship both palettes and both languages in one SVG, chosen from the reader's system colour preference and interface language. An image cannot see GitHub's page theme, so a dark system with a light GitHub still gets a dark card; set `theme` or `lang` explicitly for a fixed look.

`theme=transparent` drops the background card and every background-coloured decoration, so the chart sits directly on the page behind it; the SVG still ships both palettes, so text, grid and axes stay legible on light and dark pages alike.

Colours are CSS custom properties in an inline `<style>` element, so the SVG needs CSS variable support. Renderers that ignore `var()` (cairosvg, for example) drop every text element — title, axis labels and legend — leaving only curves and grid, and neither `lang` nor `theme` avoids this. Use a CSS-capable renderer, or the PNG route above, for PDF or image pipelines.

`rating` is the weighted average from 1 to 5, `ratings` the number of ratings. Downloads use the left axis, rating metrics the right; with both rating metrics selected, paired right-axis labels show average / count. Lines follow real observation timestamps, rating gaps stay disconnected, and a range starting after the first observation carries the last known value to the boundary — correct for cumulative metrics.

### Developer card parameters

`/api/developer/{owner}` and `/api/png/developer/{owner}` aggregate every published SiYuan bazaar package owned by `owner` (matched case-insensitively against repository owners in `summary.json`) into a single profile card with their GitHub avatar (inlined as a `data:` URI), total downloads, 24h delta, package count, weighted average rating, category distribution and top packages.

| Parameter | Values                                                                                             | Default                             |
| --------- | -------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `layout`  | `full`, `compact`                                                                                  | `full`                              |
| `type`    | Comma-separated `plugins`, `themes`, `widgets`, `icons`, `templates`                               | All categories                      |
| `limit`   | Integer from 1 to 10 (top packages in `full` layout)                                               | `5`                                 |
| `hide`    | Comma-separated `avatar`, `rating`, `delta`, `types`, `packages`                                   | —                                   |
| `name`    | Custom display name (1 to 60 printable characters)                                                 | GitHub `owner`                      |
| `icons`   | `true`, `false`; show bazaar package icons in top list (falls back to dots on failure)             | `false`                             |
| `theme`   | `light`, `dark`, `auto`, `transparent`; PNG cards take the first two and `transparent`, not `auto` | `auto`, or `light` on the PNG route |
| `width`   | Integer from 320 to 1600                                                                           | `540`                               |
| `height`  | Integer from 140 to 1000; auto-sized to content when omitted                                       | Auto                                |
| `title`   | `true`, `false`                                                                                    | `true`                              |
| `updated` | `true`, `false`; show the upstream update time                                                     | `true`                              |
| `lang`    | `en`, `zh`, `auto`                                                                                 | `auto`                              |

### Structured JSON data API

`/api/data/chart/{owner}/{repo}` and `/api/data/developer/{owner}` expose the full structured JSON datasets behind the package charts and developer profile cards for third-party dashboards, bots, widgets and custom visualisations.

Unlike the image routes, JSON data endpoints return standard REST HTTP status codes (`200`, `400`, `404`, `405`, `502`, `503`) with a structured bilingual error body (`{ schema, error: { code, status, message, hint, localized: { en, zh }, params? } }`), support `HEAD` and `OPTIONS` CORS preflight, and share the same 30-minute edge cache and 24-hour upstream-outage stale fallback (`X-Chart-Status: stale`, `X-Cache: STALE`).

**`GET /api/data/chart/{owner}/{repo}`** returns canonical package metadata (including bilingual `displayNames` and `descriptions` from the official SiYuan bazaar catalog when available), current snapshot metrics with 24h deltas and five-star rating distribution, computed range analytics (`start`, `end`, `delta`, `deltaPercent`, `min`, `max`, `averagePerDay`, `spanDays`), `sparklines`, `links`, and the full `series` (Unix millisecond timestamps, ISO-8601 UTC strings, `synthetic` carry-forward flag, metrics, and per-point `ratingDistribution`).

| Parameter      | Values                                                           | Default                    |
| -------------- | ---------------------------------------------------------------- | -------------------------- |
| `metrics`      | Comma-separated `downloads`, `rating`, `ratings`                 | `downloads,rating,ratings` |
| `range`        | `30d`, `90d`, `1y`, `all`                                        | `all`                      |
| `start`, `end` | UTC dates, `YYYY-MM-DD`; pass either or both, instead of `range` | —                          |
| `lang`         | `en`, `zh`, `auto` (controls top-level error text language)      | `auto`                     |

**`GET /api/data/developer/{owner}`** returns canonical GitHub developer identity, all bazaar author aliases, aggregated `summary` KPIs (downloads, 24h deltas, weighted rating with aggregated five-star distribution, `topPackage`), per-category `categories` breakdowns (`counts`, `allCounts`, `breakdown` with shares and ratings), and the full detailed `packages` list (with bilingual `displayNames`/`descriptions`, `sparklines`, `rating.distribution`, `downloadShare` and per-package `links`).

| Parameter | Values                                                               | Default        |
| --------- | -------------------------------------------------------------------- | -------------- |
| `type`    | Comma-separated `plugins`, `themes`, `widgets`, `icons`, `templates` | All categories |
| `sort`    | `downloads`, `rating`, `ratings`, `delta24h`, `updated`, `name`      | `downloads`    |
| `limit`   | Integer from 1 to 100 (caps `packages`; `summary` covers all)        | All packages   |
| `lang`    | `en`, `zh`, `auto` (controls top-level error text language)          | `auto`         |

### Examples

```text
/api/chart/OWNER/REPO?metrics=downloads&range=30d&area=true
/api/chart/OWNER/REPO?metrics=downloads,rating&theme=dark&width=960&height=480
/api/chart/OWNER/REPO?metrics=rating,ratings&start=2026-08-01&end=2026-10-01&lang=zh
/api/png/chart/OWNER/REPO?metrics=downloads&range=90d&theme=dark
/api/developer/OWNER?layout=full&limit=5
/api/developer/OWNER?layout=compact&theme=dark&type=plugins
/api/png/developer/OWNER?theme=light&lang=zh
/api/data/chart/OWNER/REPO?range=90d
/api/data/developer/OWNER?sort=downloads
```

The SVG is intentionally static: no scripts, external resources, cookies or runtime browser dependencies, so GitHub's image proxy can cache and render it safely.

## API description

[`GET /openapi.yaml`](https://siyuan-bazaar-stats-graph.sr1.cc.cd/openapi.yaml) serves the OpenAPI 3.1 description of all chart, developer card and structured JSON data endpoints: parameters and defaults, JSON response schemas, status and cache headers, error semantics and examples. Use it to generate clients or feed tooling; the README only summarises what it documents.

The [API reference](https://siyuan-bazaar-stats-graph.sr1.cc.cd/docs) renders that same document with Swagger UI, so every parameter can be filled in and the endpoints called from the browser. Both the reference and its Swagger UI assets are served by this Worker; nothing is loaded from a third party.

## Data

- Package mappings come from the upstream stats summary, with the official SiYuan bazaar catalog as fallback.
- History comes from upstream package detail JSON, with raw monthly snapshots as fallback. Observations are change-only, collected every 30 minutes at best since August 2026, and GitHub scheduling may delay them by hours. Charts show the upstream data's last update time — the newest observation, in UTC to the second — as small muted text at the bottom right, or below the legend when the chart is too narrow; hide it with `updated=false`. The title carries no date.
- Timestamps are the bazaar's `publishedAt`, not the collection time, so spacing is uneven and a quiet period has no point.
- Delisted packages leave the upstream artifacts, so their charts report `packageNotFound`.
- Artifacts carry `schema`; any other value is shown as an error rather than read with possibly changed field meanings. The upstream [data contract](https://github.com/TCOTC/siyuan-bazaar-stats/blob/main/docs/data-contract.md) freezes fields, URLs and snapshot semantics.
- Charts are cached for 30 minutes, so a new observation appears up to 30 minutes after upstream publishes it.

No history database is copied or redistributed, and no field beyond those listed in [NOTICE.md](./NOTICE.md) reaches a chart, so upstream corrections flow into the next refresh.

## Development

Requires Node.js 22.23+ or 24.22+, pnpm, and the [Cloudflare `cf` CLI](https://developers.cloudflare.com/cf/).

```sh
pnpm install
pnpm run dev          # cf dev
pnpm test             # unit and data-contract tests
pnpm run typecheck
pnpm run build        # cf build
pnpm run check        # all local checks
pnpm run demo:check   # typecheck, build and verify the SiYuan plugin demo
pnpm run deploy       # cf deploy, after cf auth login
```

## License and attribution

Source code is [MIT](./LICENSE).

Charts display statistics from [TCOTC/siyuan-bazaar-stats](https://github.com/TCOTC/siyuan-bazaar-stats), published under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [NOTICE.md](./NOTICE.md) covers attribution, the fields used, the transformations applied and re-use of chart images; files and icons from the `b3logfile.com` hosts belong to their providers and are covered by neither license. Not affiliated with or endorsed by SiYuan Note or the SiYuan bazaar.
