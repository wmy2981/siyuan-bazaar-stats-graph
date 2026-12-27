# Bazaar Stats Demo

[简体中文](./README.zh-CN.md) | [License](./LICENSE)

A reference SiYuan Note plugin demonstrating how to consume the structured JSON data APIs (`GET /api/data/chart/{owner}/{repo}` and `GET /api/data/developer/{owner}`) and render native SiYuan-styled package trend charts and developer profile cards entirely on the client.

## Features

- **Native SiYuan UI & Theme Support**: Built with native TypeScript, DOM, SVG, SCSS, and SiYuan `--b3-*` theme variables (`Dialog`, `Setting`, `b3-button`, `b3-text-field`, `b3-select`, `b3-switch`, `b3-slider`, `b3-list-item`, and built-in SVG icons). Automatically adapts to Daylight, Midnight, and third-party themes.
- **Interactive Package Trend Chart**:
  - Multi-metric combinations (`downloads`, `rating`, `ratings`) with automatic dual Y-axis scaling.
  - Preserves rating gap semantics (missing rating intervals stay disconnected instead of bridging across gaps) and flags window boundary baselines (`synthetic`).
  - Interactive pointer crosshair and tooltip, KPI summary cards, 24h deltas, five-star rating distribution bars, and attribution metadata.
  - Supports preset ranges (`30d`, `90d`, `1y`, `all`) and custom UTC `start`/`end` dates.
- **Developer Profile Card**:
  - Supports `full` and `compact` layouts, package category filtering (`plugins`, `themes`, `widgets`, `icons`, `templates`), all 6 sort orders (`downloads`, `rating`, `ratings`, `delta24h`, `updated`, `name`), and `limit` (0 = all, or 1–100).
  - Renders stacked category share bars, aggregated five-star ratings, inline SVG download sparklines, and package icons with fallback icons.
  - Fine-grained section visibility controls (`avatar`, `rating`, `delta`, `types`, `packages`, `sparklines`, `title`, `updated`) and custom display name overrides.
  - Click any package row to drill down into its trend chart, or click a package author to jump to the developer card.
- **Full Settings & Live Parameter Drawer**:
  - Native SiYuan `Setting` dialog for all defaults (API base URL, timeout, memory cache TTL, language, verbose debug logging, chart and developer defaults, cache clear, and reset).
  - Collapsible live parameter drawer inside the dialog: visual options re-render immediately from memory without redundant network requests, and current parameters can be saved as defaults in one click.
- **SiYuan Kernel Proxy Compliance**: All external HTTP requests go through `/api/network/forwardProxy` with explicit kernel error code and REST HTTP status handling, displaying bilingual structured API errors and hints.

## Entry Points

- **Top bar icon**: Click to open the statistics dialog; right-click for quick actions (Package Chart, Developer Card, Settings).
- **Commands**: Open Bazaar Stats panel, Open package trend chart, Open developer profile card, Open Bazaar Stats settings.
- **Plugin settings**: Accessible from SiYuan Settings -> Marketplace -> Installed Plugins, or via the toolbar button inside the dialog.

## Development & Packaging

Requires Node.js >= 24 and pnpm (managed via the root pnpm workspace, sharing `vite`, `typescript`, and `@types/node` through `catalog:`).

```bash
# Run once from the repository root
pnpm install

# Then from examples/siyuan-plugin-demo/ (or via pnpm --filter siyuan-bazaar-stats-demo)
pnpm run render:icon
pnpm run render:preview
pnpm run typecheck
pnpm run build
pnpm run verify:package
```

`pnpm run build` generates `dist/` and a flat `package.zip` ready to install into a SiYuan workspace.

## Limitations & Data Attribution

- Network access to the configured structured data API is required (default: `https://siyuan-bazaar-stats-graph.sr1.cc.cd`).
- Historical stats data is provided by [TCOTC/siyuan-bazaar-stats](https://github.com/TCOTC/siyuan-bazaar-stats) under CC BY 4.0.
- Disabled in SiYuan Publish mode (`disabledInPublish: true`).
- Uninstalling the plugin preserves saved user settings in `data/storage/petal/siyuan-bazaar-stats-demo/`.

## License

[MIT](./LICENSE)
