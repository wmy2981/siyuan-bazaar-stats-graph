# AGENTS.md

## Overview

`examples/siyuan-plugin-demo` is a standalone SiYuan Note plugin (`siyuan-bazaar-stats-demo`) demonstrating how to consume the structured JSON data APIs (`/api/data/chart/{owner}/{repo}` and `/api/data/developer/{owner}`) and render SiYuan-native charts and developer cards on the client.

## Commands

Dependencies are installed once from the repository root via `pnpm install` (shared pnpm workspace with `catalog:` for `vite`, `typescript`, and `@types/node`). Run plugin scripts from `examples/siyuan-plugin-demo/` (or from root via `pnpm run demo:check`):

- `pnpm run typecheck`: TypeScript type checking (`tsc --noEmit`).
- `pnpm run render:icon`: Render `assets/icon.svg` to `assets/icon.png` (160x160, <= 64 KiB).
- `pnpm run render:preview`: Render `assets/preview.html` to `assets/preview.png` (1024x768, <= 512 KiB).
- `pnpm run build`: Production build to `dist/` and flat `package.zip` (CommonJS `index.js`, `siyuan` external).
- `pnpm run verify:package`: Validate `package.zip` structure, manifest fields, image magic bytes, and size limits.
- `pnpm run dev`: Watch build to local root (`index.js`, `index.css`, `i18n/`) for local loading.

## Module Structure

- `src/index.ts`: Plugin lifecycle (`onload`, `openSetting`, `onDataChanged`, `onunload`, `uninstall`), top bar entry, and commands.
- `src/types.ts`: Structured JSON API response contracts and `PluginSettings` schema.
- `src/settings.ts`: Defaults, normalization/validation, timeout-guarded `loadData`, and serialized `saveData` with `/api/file/getFile` disk check.
- `src/api.ts`: URL builders, in-memory TTL cache, and `/api/network/forwardProxy` JSON client with explicit kernel error code checks.
- `src/format.ts`: Localization picker, number/date formatting, built-in SiYuan SVG icon helper, and sparkline generator.
- `src/chart-renderer.ts`: Client-side SVG multi-metric trend chart renderer with dual Y-axes, disconnected rating gaps, interactive crosshair/tooltip, KPI grid, and five-star rating breakdown.
- `src/developer-renderer.ts`: Client-side developer profile card renderer with `full`/`compact` layouts, category share breakdown, sparklines, section hiding, and package drill-down.
- `src/panel.ts`: Native `Dialog` workspace with view switcher, collapsible live parameter drawer, zero-network visual re-rendering, and clipboard URL copy.
- `src/setting-dialog.ts`: Native `Setting` dialog exposing all connection, chart, developer, and maintenance options.
- `src/logger.ts`: Prefixed centralized logger (verbose debug logs disabled by default).
- `src/index.scss`: SiYuan `--b3-*` theme-variable-only stylesheet with `sbs-demo-` class prefix.

## Constraints

- Keep `index.js` CommonJS and `siyuan` external.
- Route all external HTTP calls through `/api/network/forwardProxy`; do not introduce Node/Electron APIs.
- Keep `plugin.json` and `package.json` versions aligned; `disabledInPublish` stays `true`.
- Re-run `render:icon` / `render:preview`, `build`, and `verify:package` whenever `assets/icon.svg` or `assets/preview.html` changes.
