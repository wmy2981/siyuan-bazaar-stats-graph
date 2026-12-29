/** Static developer profile card SVG layout, theming, localisation and safety checks. */
import { describe, expect, it } from 'vitest'
import type { DeveloperProfile } from '../src/data'
import { renderDeveloperCard, type DeveloperCardOptions } from '../src/developer'

const sampleProfile: DeveloperProfile = {
  owner: 'wmy2981',
  author: 'wmy2981',
  packageCount: 6,
  ratedPackageCount: 5,
  totalDownloads: 1787,
  downloadDelta24h: 28,
  ratingAverage: 4.94,
  ratingCount: 17,
  ratingCountDelta24h: 2,
  typeCounts: { plugins: 5, themes: 1 },
  packages: [
    {
      name: 'some-settings-siyuan',
      displayName: '一些设置',
      type: 'plugins',
      repo: 'wmy2981/some-settings-siyuan',
      downloads: 385,
      downloadDelta24h: 7,
      ratingAverage: 5,
      ratingCount: 2,
    },
    {
      name: 's3-usage-siyuan',
      displayName: 'S3 桶用量',
      type: 'plugins',
      repo: 'wmy2981/s3-usage-siyuan',
      downloads: 221,
      downloadDelta24h: 0,
      ratingAverage: 5,
      ratingCount: 2,
    },
    {
      name: 'ai-title-siyuan',
      displayName: 'AI 标题生成',
      type: 'plugins',
      repo: 'wmy2981/ai-title-siyuan',
      downloads: 199,
      downloadDelta24h: 0,
      ratingAverage: 5,
      ratingCount: 4,
    },
    {
      name: 'bazaar-changelog',
      displayName: '集市更新日志',
      type: 'plugins',
      repo: 'wmy2981/bazaar-changelog',
      downloads: 198,
      downloadDelta24h: 2,
      ratingAverage: 5,
      ratingCount: 1,
    },
    {
      name: 'basic-theme-siyuan',
      displayName: '经典思源',
      type: 'themes',
      repo: 'wmy2981/basic-theme-siyuan',
      downloads: 40,
      downloadDelta24h: 10,
      ratingAverage: 4.5,
      ratingCount: 2,
    },
    {
      name: 'edit-ignore-files-siyuan',
      displayName: '编辑忽略文件',
      type: 'plugins',
      repo: 'wmy2981/edit-ignore-files-siyuan',
      downloads: 15,
      downloadDelta24h: 0,
      ratingAverage: 5,
      ratingCount: 1,
    },
  ],
  lastUpdated: Date.UTC(2026, 11, 26, 23, 47, 34),
}

const baseOptions: DeveloperCardOptions = {
  owner: 'wmy2981',
  layout: 'full',
  limit: 5,
  hide: [],
  theme: 'auto',
  lang: 'auto',
  width: 540,
  title: true,
  updated: true,
}

const svgHeight = (svg: string) => Number(/height="([\d.]+)"/.exec(svg)?.[1])

describe('developer profile card SVG', () => {
  it('renders a bilingual auto-themed full card with auto-height and top packages', () => {
    const svg = renderDeveloperCard(sampleProfile, baseOptions)
    expect(svg).toContain('data-kind="developer"')
    expect(svg).toContain('data-layout="full"')
    expect(svg).toContain('data-lang="auto"')
    expect(svg).toContain('<switch>')
    expect(svg).toContain('@media (prefers-color-scheme:dark)')
    expect(svg).toContain('1,787')
    expect(svg).toContain('+28 / 24h')
    expect(svg).toContain('4.94')
    expect(svg).toContain('Top Packages')
    expect(svg).toContain('热门作品')
    expect(svg).toContain('data-package="some-settings-siyuan"')
    expect(svg).not.toContain('data-package="edit-ignore-files-siyuan"')
    expect(svg).toContain('Last updated: 2026-12-26 23:47:34 UTC')
    expect(svg).toContain('最后更新：2026-12-26 23:47:34 UTC')
    expect(svg).not.toMatch(/<script|\shref\s*=|NaN/)
  })

  it('renders a shorter compact card without the top packages list', () => {
    const full = renderDeveloperCard(sampleProfile, { ...baseOptions, lang: 'en', theme: 'light' })
    const compact = renderDeveloperCard(sampleProfile, { ...baseOptions, layout: 'compact', lang: 'en', theme: 'light' })
    expect(compact).toContain('data-layout="compact"')
    expect(compact).not.toContain('data-package=')
    expect(compact).not.toContain('Top Packages')
    expect(compact).toContain('data-types="true"')
    expect(svgHeight(compact)).toBeLessThan(svgHeight(full))
  })

  it('respects hide flags, custom display name, title=false and updated=false', () => {
    const svg = renderDeveloperCard(sampleProfile, {
      ...baseOptions,
      lang: 'zh',
      theme: 'dark',
      name: 'Alice <Dev>',
      hide: ['rating', 'delta', 'types', 'packages'],
      updated: false,
    })
    expect(svg).toContain('Alice &lt;Dev&gt;')
    expect(svg).toContain('fill="#0d1117"')
    expect(svg).not.toContain('data-metric="rating"')
    expect(svg).not.toContain('data-delta="downloads"')
    expect(svg).not.toContain('data-types="true"')
    expect(svg).not.toContain('data-package=')
    expect(svg).not.toContain('data-updated="true"')

    const untitled = renderDeveloperCard(sampleProfile, { ...baseOptions, lang: 'en', title: false })
    expect(untitled).not.toContain('>wmy2981</text>')
  })

  it('omits background fills for transparent theme and uses full-bleed rect for squareCard PNG', () => {
    const transparent = renderDeveloperCard(sampleProfile, { ...baseOptions, lang: 'en', theme: 'transparent' })
    expect(transparent).not.toContain('class="dev-card"')
    expect(transparent).toContain('dev-tile-outline')
    expect(transparent).toContain('@media (prefers-color-scheme:dark)')

    const pngCard = renderDeveloperCard(sampleProfile, { ...baseOptions, lang: 'en', theme: 'light', squareCard: true })
    expect(pngCard).toContain('<rect width="100%" height="100%" fill="#ffffff"/>')
    expect(pngCard).not.toContain('<style>')
  })

  it('fits cleanly at 320x200 without overflowing rows into the footer', () => {
    const svg = renderDeveloperCard(sampleProfile, { ...baseOptions, lang: 'en', theme: 'light', width: 320, height: 200 })
    expect(svg).toContain('width="320" height="200"')
    expect(svg).not.toContain('NaN')
    // Only rows that actually fit above the footer should be emitted.
    const packages = [...svg.matchAll(/data-package="[^"]+"/g)]
    expect(packages.length).toBeLessThanOrEqual(2)
    expect(svg).toContain('data-updated="true"')
  })

  it('handles developers with no ratings gracefully', () => {
    const unrated: DeveloperProfile = {
      ...sampleProfile,
      ratedPackageCount: 0,
      ratingAverage: undefined,
      ratingCount: 0,
      packages: sampleProfile.packages.map((p) => ({ ...p, ratingAverage: undefined, ratingCount: 0 })),
    }
    const en = renderDeveloperCard(unrated, { ...baseOptions, lang: 'en' })
    const zh = renderDeveloperCard(unrated, { ...baseOptions, lang: 'zh' })
    expect(en).toContain('No ratings')
    expect(zh).toContain('暂无评分')
  })

  it('embeds a safe inline GitHub avatar once in bilingual cards and respects hide=avatar', () => {
    const dataUri = 'data:image/png;base64,iVBORw0KGgo='
    const withAvatar = renderDeveloperCard({ ...sampleProfile, avatar: dataUri }, baseOptions)
    expect(withAvatar).toContain(`data-avatar="true" href="${dataUri}"`)
    expect(withAvatar).toMatch(/clipPath id="dev-[0-9a-f]{8}-avatar-clip"/)
    // Two cards for different owners use distinct <defs> clipPath IDs so inline SVGs never collide.
    const otherAvatar = renderDeveloperCard({ ...sampleProfile, owner: 'other-dev', avatar: dataUri }, { ...baseOptions, owner: 'other-dev' })
    const idA = /clipPath id="(dev-[0-9a-f]{8}-avatar-clip)"/.exec(withAvatar)?.[1]
    const idB = /clipPath id="(dev-[0-9a-f]{8}-avatar-clip)"/.exec(otherAvatar)?.[1]
    expect(idA).toBeTruthy()
    expect(idB).toBeTruthy()
    expect(idA).not.toBe(idB)
    // Even for bilingual lang=auto cards, the avatar is emitted once outside <switch>.
    expect(withAvatar.match(/data-avatar="true"/g)).toHaveLength(1)

    // External URLs are refused to preserve self-contained SVGs.
    const unsafe = renderDeveloperCard({ ...sampleProfile, avatar: 'https://github.com/wmy2981.png' }, { ...baseOptions, lang: 'en' })
    expect(unsafe).not.toContain('data-avatar="true"')
    expect(unsafe).not.toContain('https://github.com/wmy2981.png')

    // hide=avatar suppresses both the avatar and the fallback icon.
    const hidden = renderDeveloperCard({ ...sampleProfile, avatar: dataUri }, { ...baseOptions, lang: 'en', hide: ['avatar'] })
    expect(hidden).not.toContain('data-avatar="true"')
    expect(hidden).not.toContain('M8 1.6L14 4.8')
  })

  it('renders per-language package display names in en, zh and auto modes', () => {
    const localized: DeveloperProfile = {
      ...sampleProfile,
      packages: [{ ...sampleProfile.packages[0]!, displayNames: { en: 'Some Settings', zh: '一些设置' } }],
    }
    const en = renderDeveloperCard(localized, { ...baseOptions, lang: 'en' })
    expect(en).toContain('Some Settings')
    expect(en).not.toContain('一些设置')

    const zh = renderDeveloperCard(localized, { ...baseOptions, lang: 'zh' })
    expect(zh).toContain('一些设置')
    expect(zh).not.toContain('Some Settings')

    const auto = renderDeveloperCard(localized, { ...baseOptions, lang: 'auto' })
    expect(auto).toContain('Some Settings')
    expect(auto).toContain('一些设置')
  })

  it('omits package icons by default, embeds them once when icons=true, and falls back to dots per row', () => {
    const iconUri = 'data:image/png;base64,iVBORw0KGgo='
    const withIcons: DeveloperProfile = {
      ...sampleProfile,
      packages: [{ ...sampleProfile.packages[0]!, icon: iconUri }, { ...sampleProfile.packages[1]! }],
    }
    // Disabled by default: every row renders its category dot.
    const defaultCard = renderDeveloperCard(withIcons, { ...baseOptions, lang: 'en' })
    expect(defaultCard).not.toContain('data-package-icon=')
    expect(/<g data-package="some-settings-siyuan">.*?<\/g>/.exec(defaultCard)?.[0]).toContain('<circle ')

    // Enabled via icons=true: icon emitted once outside <switch>, missing row falls back to dot.
    const auto = renderDeveloperCard(withIcons, { ...baseOptions, icons: true })
    expect(auto).toContain(`data-package-icon="some-settings-siyuan" href="${iconUri}"`)
    expect(auto.match(/data-package-icon="some-settings-siyuan"/g)).toHaveLength(1)
    expect(auto).not.toContain('data-package-icon="s3-usage-siyuan"')

    const en = renderDeveloperCard(withIcons, { ...baseOptions, lang: 'en', icons: true })
    const row1 = /<g data-package="some-settings-siyuan">.*?<\/g>/.exec(en)?.[0] ?? ''
    const row2 = /<g data-package="s3-usage-siyuan">.*?<\/g>/.exec(en)?.[0] ?? ''
    expect(row1).not.toContain('<circle ')
    expect(row2).toContain('<circle ')
  })

  it('renders Octicons SVG icons instead of dots for the three KPI tiles', () => {
    const dark = renderDeveloperCard(sampleProfile, { ...baseOptions, lang: 'zh', theme: 'dark' })
    const downloadsTile = /<g data-metric="downloads">.*?<\/g><g data-metric="packages">/.exec(dark)?.[0] ?? ''
    const packagesTile = /<g data-metric="packages">.*?<\/g><g data-metric="rating">/.exec(dark)?.[0] ?? ''
    const ratingTile = /<g data-metric="rating">.*?<\/g><g data-types="true">/.exec(dark)?.[0] ?? ''

    expect(downloadsTile).toContain('data-icon="downloads"')
    expect(downloadsTile).toContain('fill="#58a6ff"')
    expect(downloadsTile).not.toContain('<circle ')

    expect(packagesTile).toContain('data-icon="packages"')
    expect(packagesTile).toContain('fill="#bc8cff"')
    expect(packagesTile).not.toContain('<circle ')

    expect(ratingTile).toContain('data-icon="rating"')
    expect(ratingTile).toContain('fill="#f0a342"')
    expect(ratingTile).not.toContain('<circle ')
    expect(ratingTile.match(/<path /g)).toHaveLength(1)

    const auto = renderDeveloperCard(sampleProfile, { ...baseOptions, lang: 'en', theme: 'auto' })
    expect(auto).toContain('data-icon="downloads"')
    expect(auto).toContain('class="dev-downloads"')
    expect(auto).toContain('data-icon="packages"')
    expect(auto).toContain('class="dev-rating"')
    expect(auto).toContain('data-icon="rating"')
    expect(auto).toContain('class="dev-ratings"')
  })
})
