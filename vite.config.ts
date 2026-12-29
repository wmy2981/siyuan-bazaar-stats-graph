/** The Cloudflare plugin supplies the worker entry point, static assets and the dev server. */
import { copyFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { cloudflare } from '@cloudflare/vite-plugin'
import { defineConfig } from 'vite'

const require = createRequire(import.meta.url)
const publicDir = resolve(import.meta.dirname, '.cloudflare/public')

/** Stage swagger-ui-dist files as Cloudflare Static Assets so they stay self-hosted without bloating the Worker bundle. */
function stageSwaggerAssets(): void {
  const docsDir = resolve(publicDir, 'docs')
  mkdirSync(docsDir, { recursive: true })
  copyFileSync(require.resolve('swagger-ui-dist/swagger-ui-bundle.js'), resolve(docsDir, 'swagger-ui-bundle.js'))
  copyFileSync(require.resolve('swagger-ui-dist/swagger-ui.css'), resolve(docsDir, 'swagger-ui.css'))
}

stageSwaggerAssets()

export default defineConfig({
  publicDir,
  plugins: [cloudflare()],
})
