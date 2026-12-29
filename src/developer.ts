/**
 * Renders a developer's SiYuan bazaar profile as a self-contained, static SVG card.
 *
 * Follows the same visual language and constraints as src/chart.ts: GitHub Primer
 * and SiYuan Daylight/Midnight palettes, CSS custom properties for auto/transparent
 * themes, <switch systemLanguage> for bilingual auto cards, and zero scripts or
 * external assets.
 */
import downloadIconSvg from '@primer/octicons/build/svg/download-16.svg?raw'
import packageIconSvg from '@primer/octicons/build/svg/package-16.svg?raw'
import starIconSvg from '@primer/octicons/build/svg/star-16.svg?raw'
import type { ChartLanguage, Theme } from './chart'
import type { DeveloperPackage, DeveloperProfile, PackageType } from './data'

export type DeveloperLayout = 'full' | 'compact'
export type DeveloperHideSection = 'avatar' | 'rating' | 'delta' | 'types' | 'packages'
type ResolvedLanguage = Exclude<ChartLanguage, 'auto'>

/** Normalised developer card parameters, already validated by parseDeveloperOptions(). */
export interface DeveloperCardOptions {
  owner: string
  layout: DeveloperLayout
  types?: PackageType[]
  limit: number
  hide: DeveloperHideSection[]
  name?: string
  /** Whether to render inline bazaar package icons in the top packages list; defaults to false. */
  icons?: boolean
  theme: Theme
  lang: ChartLanguage
  width: number
  /** Explicit card height in pixels; when omitted the card sizes itself to fit. */
  height?: number
  title: boolean
  updated: boolean
  /** Omit the background card and opaque fills (used by theme=transparent and PNG). */
  transparent?: boolean
  /** Fill the card edge to edge for PNG output so no corner pixel stays transparent. */
  squareCard?: boolean
}

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif"
const CHINESE_LANGUAGES = 'zh-CN,zh-SG,zh-TW,zh-HK,zh-MO,zh-Hans,zh-Hant,zh'
const TYPE_ORDER: readonly PackageType[] = ['plugins', 'themes', 'widgets', 'icons', 'templates']

const TYPE_LABELS: Record<PackageType, { en: string; zh: string }> = {
  plugins: { en: 'Plugins', zh: '插件' },
  themes: { en: 'Themes', zh: '主题' },
  widgets: { en: 'Widgets', zh: '挂件' },
  icons: { en: 'Icons', zh: '图标' },
  templates: { en: 'Templates', zh: '模板' },
}

type PaletteKey = 'background' | 'border' | 'surface' | 'foreground' | 'title' | 'grid' | 'muted' | 'downloads' | 'rating' | 'ratings' | 'positive' | 'track'

const PALETTE: Record<'light' | 'dark', Record<PaletteKey, string>> = {
  light: {
    background: '#ffffff',
    border: '#d1d9e0',
    surface: '#f6f8fa',
    foreground: '#59636e',
    title: '#1f2328',
    grid: '#eaeef2',
    muted: '#6e7781',
    downloads: '#0969da',
    rating: '#8250df',
    ratings: '#d16914',
    positive: '#1a7f37',
    track: '#eaeef2',
  },
  dark: {
    background: '#0d1117',
    border: '#30363d',
    surface: '#161b22',
    foreground: '#9198a1',
    title: '#f0f6fc',
    grid: '#21262d',
    muted: '#7d8590',
    downloads: '#58a6ff',
    rating: '#bc8cff',
    ratings: '#f0a342',
    positive: '#3fb950',
    track: '#21262d',
  },
}

const TYPE_COLOR_KEY: Record<PackageType, PaletteKey> = {
  plugins: 'downloads',
  themes: 'rating',
  widgets: 'ratings',
  icons: 'positive',
  templates: 'foreground',
}

const DEV_AUTO_STYLE = `<style>svg{--dev-background:${PALETTE.light.background};--dev-border:${PALETTE.light.border};--dev-surface:${PALETTE.light.surface};--dev-foreground:${PALETTE.light.foreground};--dev-title:${PALETTE.light.title};--dev-grid:${PALETTE.light.grid};--dev-muted:${PALETTE.light.muted};--dev-downloads:${PALETTE.light.downloads};--dev-rating:${PALETTE.light.rating};--dev-ratings:${PALETTE.light.ratings};--dev-positive:${PALETTE.light.positive};--dev-track:${PALETTE.light.track}}.dev-card{fill:var(--dev-background);stroke:var(--dev-border)}.dev-tile{fill:var(--dev-surface);stroke:var(--dev-grid)}.dev-tile-outline{fill:none;stroke:var(--dev-border)}.dev-divider{stroke:var(--dev-grid)}.dev-foreground{fill:var(--dev-foreground)}.dev-title{fill:var(--dev-title)}.dev-muted{fill:var(--dev-muted)}.dev-downloads{fill:var(--dev-downloads)}.dev-rating{fill:var(--dev-rating)}.dev-ratings{fill:var(--dev-ratings)}.dev-positive{fill:var(--dev-positive)}.dev-track{fill:var(--dev-track)}.dev-stroke-downloads{stroke:var(--dev-downloads)}.dev-stroke-border{stroke:var(--dev-border)}@media (prefers-color-scheme:dark){svg{--dev-background:${PALETTE.dark.background};--dev-border:${PALETTE.dark.border};--dev-surface:${PALETTE.dark.surface};--dev-foreground:${PALETTE.dark.foreground};--dev-title:${PALETTE.dark.title};--dev-grid:${PALETTE.dark.grid};--dev-muted:${PALETTE.dark.muted};--dev-downloads:${PALETTE.dark.downloads};--dev-rating:${PALETTE.dark.rating};--dev-ratings:${PALETTE.dark.ratings};--dev-positive:${PALETTE.dark.positive};--dev-track:${PALETTE.dark.track}}}</style>`

const followsReader = (theme: Theme): boolean => theme === 'auto' || theme === 'transparent'
const isTransparent = (options: DeveloperCardOptions): boolean => options.transparent === true || options.theme === 'transparent'

const escapeXml = (value: unknown): string =>
  String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;')
const num = (value: number): string => String(Math.round(value * 100) / 100)
const dateTime = (timestamp: number): string => `${new Date(timestamp).toISOString().slice(0, 19).replace('T', ' ')} UTC`

function measureText(text: string, fontSize: number): number {
  let width = 0
  for (const character of text) {
    const code = character.codePointAt(0)!
    if (code === 32) width += fontSize * 0.32
    else if (code > 0xff) width += fontSize
    else width += fontSize * 0.6
  }
  return width
}

function fitText(text: string, width: number, fontSize: number): string {
  if (width <= 0) return ''
  if (measureText(text, fontSize) <= width) return text
  let fitted = ''
  for (const character of text) {
    if (measureText(`${fitted}${character}…`, fontSize) > width) break
    fitted += character
  }
  return fitted ? `${fitted}…` : '…'
}

/** Format whole counts with comma separators, compacting only when tight. */
function formatInt(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function formatCompactInt(value: number, maxWidth: number, fontSize: number): string {
  const full = formatInt(value)
  if (measureText(full, fontSize) <= maxWidth) return full
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 100_000 ? 0 : 1).replace(/\.0$/, '')}k`
  return full
}

function formatSigned(value: number): string {
  const formatted = formatInt(Math.abs(value))
  return value > 0 ? `+${formatted}` : value < 0 ? `-${formatted}` : '0'
}

/** Small 5-point vector star centered at (cx, cy) with outer radius r. */
function starPath(cx: number, cy: number, r: number): string {
  const inner = r * 0.44
  const points: string[] = []
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5
    const radius = i % 2 === 0 ? r : inner
    points.push(`${i === 0 ? 'M' : 'L'}${num(cx + Math.cos(angle) * radius)},${num(cy + Math.sin(angle) * radius)}`)
  }
  return `${points.join('')}Z`
}

type KpiIconName = 'downloads' | 'packages' | 'rating'

const extractSvgInner = (raw: string): string => {
  const match = /<svg\b[^>]*>([\s\S]*?)<\/svg>/i.exec(raw)
  if (!match) throw new Error('Invalid SVG icon asset')
  return match[1]!.trim()
}

/** GitHub Primer Octicons (16x16) for the three KPI tile labels. */
const KPI_ICONS: Record<KpiIconName, string> = {
  downloads: extractSvgInner(downloadIconSvg),
  packages: extractSvgInner(packageIconSvg),
  rating: extractSvgInner(starIconSvg),
}

function renderKpiIcon(name: KpiIconName, x: number, y: number, size: number, paintFill: string): string {
  const scale = size / 16
  return `<g data-icon="${name}" transform="translate(${num(x)},${num(y)}) scale(${num(scale)})" ${paintFill}>${KPI_ICONS[name]}</g>`
}

/** Minimal geometric package icon for the header (16x16 box scaled to size). */
function bazaarIcon(x: number, y: number, size: number, paintStroke: string): string {
  const s = size / 16
  return `<g transform="translate(${num(x)},${num(y)}) scale(${num(s)})" fill="none" ${paintStroke} stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 1.6L14 4.8V11.2L8 14.4L2 11.2V4.8Z"/><path d="M2 4.8L8 8L14 4.8"/><path d="M8 8V14.4"/></g>`
}

/** Deterministic short FNV-1a hex prefix to keep SVG <defs> IDs collision-free when multiple cards are inlined. */
function svgScopeId(profile: DeveloperProfile, options: DeveloperCardOptions): string {
  const key = [
    profile.owner.toLowerCase(),
    options.layout,
    options.types?.join(',') ?? '',
    options.name ?? '',
    options.theme,
    options.lang,
    String(options.width),
    String(options.height ?? ''),
  ].join('|')
  let hash = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

/** Validate that an avatar string is strictly an inline raster data URI. */
const SAFE_AVATAR_DATA_URI = /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/

/** Render a circular clipped GitHub avatar with a crisp 1px border ring. */
function renderAvatar(scope: string, x: number, y: number, size: number, dataUri: string, borderStroke: string): string {
  const r = size / 2
  const cx = x + r
  const cy = y + r
  const clipId = `dev-${scope}-avatar-clip`
  return `<defs><clipPath id="${clipId}"><circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r)}"/></clipPath></defs><image data-avatar="true" href="${dataUri}" x="${num(x)}" y="${num(y)}" width="${num(size)}" height="${num(size)}" clip-path="url(#${clipId})" preserveAspectRatio="xMidYMid slice"/><circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r - 0.5)}" fill="none" ${borderStroke} stroke-width="1"/>`
}

/** Render a rounded-square clipped bazaar package icon. */
function renderPackageIcon(scope: string, index: number, pkgName: string, x: number, y: number, size: number, dataUri: string): string {
  const clipId = `dev-${scope}-pkg-icon-${index}`
  return `<defs><clipPath id="${clipId}"><rect x="${num(x)}" y="${num(y)}" width="${num(size)}" height="${num(size)}" rx="3"/></clipPath></defs><image data-package-icon="${escapeXml(pkgName)}" href="${dataUri}" x="${num(x)}" y="${num(y)}" width="${num(size)}" height="${num(size)}" clip-path="url(#${clipId})" preserveAspectRatio="xMidYMid meet"/>`
}

/** True when a package carries a validated inline raster icon and icons are enabled. */
function hasValidPackageIcon(pkg: DeveloperPackage, showIcons: boolean): boolean {
  return showIcons && Boolean(pkg.icon && SAFE_AVATAR_DATA_URI.test(pkg.icon))
}

interface LayoutMetrics {
  width: number
  height: number
  compact: boolean
  padX: number
  padTop: number
  padBottom: number
  innerWidth: number
  showHeader: boolean
  headerY: number
  kpiY: number
  kpiHeight: number
  showTypes: boolean
  typesY: number
  typeEntries: { type: PackageType; count: number }[]
  showPackages: boolean
  packagesDividerY: number
  packagesHeaderY: number
  packagesListY: number
  packageRowHeight: number
  visiblePackages: DeveloperPackage[]
  showFooter: boolean
  footerY: number
}

/** Compute vertical geometry for either auto-height or an explicit fixed height. */
function computeLayout(profile: DeveloperProfile, options: DeveloperCardOptions): LayoutMetrics {
  const width = Math.max(320, Number.isFinite(options.width) ? options.width : 540)
  const hide = new Set<DeveloperHideSection>(options.hide)
  const hideTypes = hide.has('types')
  const hidePackages = options.layout === 'compact' || hide.has('packages')
  const showHeader = options.title !== false
  const showFooter = options.updated !== false && Number.isFinite(profile.lastUpdated)
  const typeEntries = hideTypes ? [] : TYPE_ORDER.map((type) => ({ type, count: profile.typeCounts[type] ?? 0 })).filter((entry) => entry.count > 0)
  const wantTypes = typeEntries.length > 0
  const maxRequested = hidePackages ? 0 : Math.min(options.limit, profile.packages.length)

  const compact = width < 420 || (options.height !== undefined && options.height < 235)
  const padX = compact ? 12 : 20
  const padTop = compact ? 12 : 18
  const padBottom = compact ? 10 : 14
  const gap = compact ? 8 : 14
  const headerHeight = showHeader ? (compact ? 24 : 28) : 0
  const kpiHeight = compact ? 54 : 66
  const typesBlockHeight = wantTypes ? (compact ? 22 : 28) : 0
  const footerHeight = showFooter ? (compact ? 14 : 16) : 0
  const pkgHeaderSpace = compact ? 22 : 28
  const packageRowHeight = compact ? 22 : 28

  let y = padTop
  const headerY = y
  if (showHeader) y += headerHeight + gap

  const kpiY = y
  y += kpiHeight

  let showTypes = wantTypes
  let typesY = y
  if (showTypes) {
    // Check if an explicit very short height can still accommodate the type strip.
    const neededWithoutPackages = y + gap + typesBlockHeight + (showFooter ? gap + footerHeight : 0) + padBottom
    if (options.height !== undefined && neededWithoutPackages > options.height) {
      showTypes = false
    } else {
      y += gap
      typesY = y
      y += typesBlockHeight
    }
  }

  let visibleCount = maxRequested
  let packagesDividerY = y
  let packagesHeaderY = y
  let packagesListY = y
  let showPackages = false

  if (maxRequested > 0) {
    const footerReserve = (showFooter ? (compact ? 8 : 12) + footerHeight : 0) + padBottom
    if (options.height !== undefined) {
      const available = options.height - y - gap - pkgHeaderSpace - footerReserve
      visibleCount = Math.max(0, Math.min(maxRequested, Math.floor(available / packageRowHeight)))
    }
    if (visibleCount > 0) {
      showPackages = true
      packagesDividerY = y + Math.round(gap / 2)
      packagesHeaderY = packagesDividerY + (compact ? 15 : 20)
      packagesListY = packagesHeaderY + (compact ? 8 : 10)
      y = packagesListY + visibleCount * packageRowHeight
    }
  }

  const autoHeight = y + (showFooter ? (compact ? 10 : 12) + footerHeight : 0) + padBottom
  const height = options.height !== undefined && Number.isFinite(options.height) ? Math.max(140, options.height) : autoHeight
  const footerY = height - padBottom

  return {
    width,
    height,
    compact,
    padX,
    padTop,
    padBottom,
    innerWidth: Math.max(1, width - padX * 2),
    showHeader,
    headerY,
    kpiY,
    kpiHeight,
    showTypes,
    typesY,
    typeEntries,
    showPackages,
    packagesDividerY,
    packagesHeaderY,
    packagesListY,
    packageRowHeight,
    visiblePackages: showPackages ? profile.packages.slice(0, visibleCount) : [],
    showFooter,
    footerY,
  }
}

/**
 * Render the language-independent chrome: outer card background and header
 * avatar/icon. Emitting these once outside <switch> avoids duplicating a base64
 * avatar across both branches in bilingual `lang=auto` documents.
 */
function renderCardChrome(profile: DeveloperProfile, options: DeveloperCardOptions, layout: LayoutMetrics, scope: string): string {
  const hide = new Set<DeveloperHideSection>(options.hide)
  const transparent = isTransparent(options)
  const dynamic = followsReader(options.theme)
  const palette = options.theme === 'dark' ? PALETTE.dark : PALETTE.light
  const paint = (name: PaletteKey, kind: 'fill' | 'stroke', cls = `dev-${name}`): string =>
    dynamic ? `class="${cls}" ${kind}="${PALETTE.light[name]}"` : `${kind}="${palette[name]}"`

  const parts: string[] = []
  if (!transparent) {
    if (options.squareCard) {
      parts.push(`<rect width="100%" height="100%" ${paint('background', 'fill')}/>`)
      parts.push(
        `<rect x="0.5" y="0.5" width="${num(Math.max(0, layout.width - 1))}" height="${num(Math.max(0, layout.height - 1))}" fill="none" ${paint('border', 'stroke', 'dev-stroke-border')} stroke-width="1"/>`,
      )
    } else if (dynamic) {
      parts.push(
        `<rect x="0.5" y="0.5" width="${num(Math.max(0, layout.width - 1))}" height="${num(Math.max(0, layout.height - 1))}" rx="6" class="dev-card" fill="${PALETTE.light.background}" stroke="${PALETTE.light.border}" stroke-width="1"/>`,
      )
    } else {
      parts.push(
        `<rect x="0.5" y="0.5" width="${num(Math.max(0, layout.width - 1))}" height="${num(Math.max(0, layout.height - 1))}" rx="6" fill="${palette.background}" stroke="${palette.border}" stroke-width="1"/>`,
      )
    }
  }

  if (layout.showHeader && !hide.has('avatar')) {
    const centerY = layout.headerY + (layout.compact ? 12 : 14)
    if (profile.avatar && SAFE_AVATAR_DATA_URI.test(profile.avatar)) {
      const avatarSize = layout.compact ? 20 : 24
      parts.push(renderAvatar(scope, layout.padX, centerY - avatarSize / 2, avatarSize, profile.avatar, paint('border', 'stroke', 'dev-stroke-border')))
    } else {
      const iconSize = layout.compact ? 15 : 18
      parts.push(bazaarIcon(layout.padX, centerY - iconSize / 2, iconSize, paint('downloads', 'stroke', 'dev-stroke-downloads')))
    }
  }

  // Inline package icons are language-independent; emitting them once here avoids
  // duplicating base64 image payloads across both branches of a bilingual <switch>.
  const showIcons = options.icons === true
  if (layout.showPackages && showIcons) {
    const iconSize = layout.compact ? 14 : 16
    const iconX = layout.padX + (layout.compact ? 16 : 20)
    for (let i = 0; i < layout.visiblePackages.length; i++) {
      const pkg = layout.visiblePackages[i]!
      if (!hasValidPackageIcon(pkg, showIcons)) continue
      const rowMid = layout.packagesListY + i * layout.packageRowHeight + layout.packageRowHeight / 2
      parts.push(renderPackageIcon(scope, i, pkg.name, iconX, rowMid - iconSize / 2, iconSize, pkg.icon!))
    }
  }

  return parts.join('')
}

/**
 * Entry point for developer card rendering.
 *
 * `lang=auto` renders both Chinese and English bodies inside a <switch> so a
 * single cached document serves both languages.
 */
export function renderDeveloperCard(profile: DeveloperProfile, options: DeveloperCardOptions): string {
  const layout = computeLayout(profile, options)
  const scope = svgScopeId(profile, options)
  const displayName = options.name || profile.owner
  if (options.lang !== 'auto') return renderDeveloperDocument(profile, options, layout, options.lang, scope)
  const chrome = renderCardChrome(profile, options, layout, scope)
  const zh = renderDeveloperDocument(profile, options, layout, 'zh', scope, true)
  const en = renderDeveloperDocument(profile, options, layout, 'en', scope, true)
  const titleId = `dev-${scope}-title`
  const descId = `dev-${scope}-desc`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(layout.width)}" height="${num(layout.height)}" viewBox="0 0 ${num(layout.width)} ${num(layout.height)}" role="img" aria-labelledby="${titleId} ${descId}" data-kind="developer" data-layout="${options.layout}" data-lang="auto" font-family="${FONT}"><title id="${titleId}">${escapeXml(displayName)} — SiYuan Bazaar</title><desc id="${descId}">SiYuan bazaar developer profile card / 思源集市开发者个人主页卡片</desc>${followsReader(options.theme) ? DEV_AUTO_STYLE : ''}${chrome}<switch><g systemLanguage="${CHINESE_LANGUAGES}" lang="zh-CN">${zh}</g><g lang="en">${en}</g></switch></svg>`
}

function renderDeveloperDocument(
  profile: DeveloperProfile,
  options: DeveloperCardOptions,
  layout: LayoutMetrics,
  lang: ResolvedLanguage,
  scope: string,
  bodyOnly = false,
): string {
  const hide = new Set<DeveloperHideSection>(options.hide)
  const showAvatar = !hide.has('avatar')
  const showRating = !hide.has('rating')
  const showDelta = !hide.has('delta')
  const transparent = isTransparent(options)
  const dynamic = followsReader(options.theme)
  const palette = options.theme === 'dark' ? PALETTE.dark : PALETTE.light
  const displayName = options.name || profile.owner
  const titleId = `dev-${scope}-title`
  const descId = `dev-${scope}-desc`

  const paint = (name: PaletteKey, kind: 'fill' | 'stroke', cls = `dev-${name}`): string =>
    dynamic ? `class="${cls}" ${kind}="${PALETTE.light[name]}"` : `${kind}="${palette[name]}"`

  const svg: string[] = bodyOnly
    ? []
    : [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${num(layout.width)}" height="${num(layout.height)}" viewBox="0 0 ${num(layout.width)} ${num(layout.height)}" role="img" aria-labelledby="${titleId} ${descId}" data-kind="developer" data-layout="${options.layout}" data-lang="${lang}" font-family="${FONT}">`,
        `<title id="${titleId}">${escapeXml(displayName)} — ${lang === 'zh' ? '思源集市' : 'SiYuan Bazaar'}</title>`,
        `<desc id="${descId}">${escapeXml(lang === 'zh' ? '思源集市开发者个人主页卡片' : 'SiYuan bazaar developer profile card')}</desc>`,
        ...(dynamic ? [DEV_AUTO_STYLE] : []),
        renderCardChrome(profile, options, layout, scope),
      ]

  // Header text (avatar or fallback icon is drawn in renderCardChrome)
  if (layout.showHeader) {
    const hasAvatar = showAvatar && Boolean(profile.avatar && SAFE_AVATAR_DATA_URI.test(profile.avatar))
    const leadingSpace = !showAvatar ? 0 : hasAvatar ? (layout.compact ? 27 : 33) : layout.compact ? 22 : 27
    const titleSize = layout.compact ? 14 : 16
    const centerY = layout.headerY + (layout.compact ? 12 : 14)

    const badgeText = (() => {
      if (layout.width < 380) return ''
      const base = lang === 'zh' ? '思源集市' : 'SiYuan Bazaar'
      if (options.types?.length === 1) {
        const only = TYPE_LABELS[options.types[0]!][lang]
        return `${only} · ${base}`
      }
      return base
    })()
    const badgeWidth = badgeText ? measureText(badgeText, 10.5) + 12 : 0
    const nameX = layout.padX + leadingSpace
    const maxNameWidth = Math.max(40, layout.width - layout.padX - nameX - badgeWidth)
    svg.push(
      `<text x="${num(nameX)}" y="${num(centerY + titleSize * 0.35)}" ${paint('title', 'fill')} font-size="${titleSize}" font-weight="600" letter-spacing="-0.01em">${escapeXml(fitText(displayName, maxNameWidth, titleSize))}</text>`,
    )
    if (badgeText) {
      svg.push(
        `<text x="${num(layout.width - layout.padX)}" y="${num(centerY + 3.5)}" text-anchor="end" ${paint('muted', 'fill')} font-size="10.5">${escapeXml(badgeText)}</text>`,
      )
    }
  }

  // KPI strip (2 or 3 equal-width tiles)
  const kpiGap = layout.compact ? 8 : 10
  const kpiCount = showRating ? 3 : 2
  const tileWidth = (layout.innerWidth - kpiGap * (kpiCount - 1)) / kpiCount
  const tilePadX = layout.compact ? 8 : 12
  const labelSize = layout.compact ? 9.5 : 10.5
  const valueSize = layout.compact ? 15 : 19
  const subSize = layout.compact ? 9 : 10

  const renderTileShell = (x: number) => {
    const cls = transparent
      ? dynamic
        ? `class="dev-tile-outline" fill="none" stroke="${PALETTE.light.border}"`
        : `fill="none" stroke="${palette.border}"`
      : dynamic
        ? `class="dev-tile" fill="${PALETTE.light.surface}" stroke="${PALETTE.light.grid}"`
        : `fill="${palette.surface}" stroke="${palette.grid}"`
    return `<rect x="${num(x)}" y="${num(layout.kpiY)}" width="${num(tileWidth)}" height="${num(layout.kpiHeight)}" rx="6" ${cls} stroke-width="1"/>`
  }

  const labelY = layout.kpiY + (layout.compact ? 15 : 18)
  const valueY = layout.kpiY + (layout.compact ? 34 : 42)
  const subY = layout.kpiY + (layout.compact ? 47 : 57)
  const maxTextW = Math.max(20, tileWidth - tilePadX * 2)
  const kpiIconSize = layout.compact ? 10 : 12
  const kpiIconY = labelY - labelSize * 0.36 - kpiIconSize / 2
  const kpiLabelOffset = kpiIconSize + (layout.compact ? 4 : 5)

  // Tile 1: Total Downloads
  {
    const x = layout.padX
    svg.push(`<g data-metric="downloads">${renderTileShell(x)}`)
    svg.push(renderKpiIcon('downloads', x + tilePadX, kpiIconY, kpiIconSize, paint('downloads', 'fill')))
    svg.push(
      `<text x="${num(x + tilePadX + kpiLabelOffset)}" y="${num(labelY)}" ${paint('foreground', 'fill')} font-size="${labelSize}">${escapeXml(fitText(lang === 'zh' ? '总下载量' : 'Downloads', maxTextW - kpiLabelOffset, labelSize))}</text>`,
    )
    svg.push(
      `<text x="${num(x + tilePadX)}" y="${num(valueY)}" ${paint('title', 'fill')} font-size="${valueSize}" font-weight="700">${escapeXml(formatCompactInt(profile.totalDownloads, maxTextW, valueSize))}</text>`,
    )
    if (showDelta && profile.downloadDelta24h !== undefined) {
      const deltaColor: PaletteKey = profile.downloadDelta24h > 0 ? 'positive' : 'muted'
      const deltaLabel = `${formatSigned(profile.downloadDelta24h)} / 24h`
      svg.push(
        `<text data-delta="downloads" x="${num(x + tilePadX)}" y="${num(subY)}" ${paint(deltaColor, 'fill')} font-size="${subSize}">${escapeXml(fitText(deltaLabel, maxTextW, subSize))}</text>`,
      )
    } else {
      const sub = lang === 'zh' ? '累计下载' : 'All-time'
      svg.push(
        `<text x="${num(x + tilePadX)}" y="${num(subY)}" ${paint('muted', 'fill')} font-size="${subSize}">${escapeXml(fitText(sub, maxTextW, subSize))}</text>`,
      )
    }
    svg.push('</g>')
  }

  // Tile 2: Packages
  {
    const x = layout.padX + tileWidth + kpiGap
    svg.push(`<g data-metric="packages">${renderTileShell(x)}`)
    svg.push(renderKpiIcon('packages', x + tilePadX, kpiIconY, kpiIconSize, paint('rating', 'fill')))
    svg.push(
      `<text x="${num(x + tilePadX + kpiLabelOffset)}" y="${num(labelY)}" ${paint('foreground', 'fill')} font-size="${labelSize}">${escapeXml(fitText(lang === 'zh' ? '集市包' : 'Packages', maxTextW - kpiLabelOffset, labelSize))}</text>`,
    )
    svg.push(
      `<text x="${num(x + tilePadX)}" y="${num(valueY)}" ${paint('title', 'fill')} font-size="${valueSize}" font-weight="700">${escapeXml(formatInt(profile.packageCount))}</text>`,
    )
    const distinctTypes = TYPE_ORDER.filter((type) => (profile.typeCounts[type] ?? 0) > 0).length
    const pkgSub =
      distinctTypes > 0
        ? lang === 'zh'
          ? `${distinctTypes} 类作品`
          : `${distinctTypes} ${distinctTypes === 1 ? 'category' : 'categories'}`
        : lang === 'zh'
          ? '公开上架'
          : 'Published'
    svg.push(
      `<text x="${num(x + tilePadX)}" y="${num(subY)}" ${paint('muted', 'fill')} font-size="${subSize}">${escapeXml(fitText(pkgSub, maxTextW, subSize))}</text>`,
    )
    svg.push('</g>')
  }

  // Tile 3: Average Rating
  if (showRating) {
    const x = layout.padX + (tileWidth + kpiGap) * 2
    svg.push(`<g data-metric="rating">${renderTileShell(x)}`)
    svg.push(renderKpiIcon('rating', x + tilePadX, kpiIconY, kpiIconSize, paint('ratings', 'fill')))
    svg.push(
      `<text x="${num(x + tilePadX + kpiLabelOffset)}" y="${num(labelY)}" ${paint('foreground', 'fill')} font-size="${labelSize}">${escapeXml(fitText(lang === 'zh' ? '加权评分' : 'Avg Rating', maxTextW - kpiLabelOffset, labelSize))}</text>`,
    )
    if (profile.ratingAverage !== undefined) {
      svg.push(
        `<text x="${num(x + tilePadX)}" y="${num(valueY)}" ${paint('title', 'fill')} font-size="${valueSize}" font-weight="700">${profile.ratingAverage.toFixed(2)}</text>`,
      )
      const countText =
        lang === 'zh' ? `${formatInt(profile.ratingCount)} 人评分` : `${formatInt(profile.ratingCount)} ${profile.ratingCount === 1 ? 'rating' : 'ratings'}`
      const ratingDelta = showDelta && profile.ratingCountDelta24h && profile.ratingCountDelta24h > 0 ? ` (+${formatInt(profile.ratingCountDelta24h)})` : ''
      svg.push(
        `<text x="${num(x + tilePadX)}" y="${num(subY)}" ${paint('muted', 'fill')} font-size="${subSize}">${escapeXml(fitText(`${countText}${ratingDelta}`, maxTextW, subSize))}</text>`,
      )
    } else {
      svg.push(`<text x="${num(x + tilePadX)}" y="${num(valueY)}" ${paint('muted', 'fill')} font-size="${valueSize}" font-weight="700">—</text>`)
      svg.push(
        `<text x="${num(x + tilePadX)}" y="${num(subY)}" ${paint('muted', 'fill')} font-size="${subSize}">${escapeXml(fitText(lang === 'zh' ? '暂无评分' : 'No ratings', maxTextW, subSize))}</text>`,
      )
    }
    svg.push('</g>')
  }

  // Package type breakdown bar + inline legend
  if (layout.showTypes) {
    svg.push('<g data-types="true">')
    const barY = layout.typesY
    const barHeight = 5
    const totalTyped = layout.typeEntries.reduce((sum, entry) => sum + entry.count, 0)
    const clipId = `dev-${scope}-type-bar-${lang}`
    svg.push(
      `<defs><clipPath id="${clipId}"><rect x="${num(layout.padX)}" y="${num(barY)}" width="${num(layout.innerWidth)}" height="${barHeight}" rx="2.5"/></clipPath></defs>`,
    )
    svg.push(`<g clip-path="url(#${clipId})">`)
    let cursor = layout.padX
    const segGap = layout.typeEntries.length > 1 ? 2 : 0
    const usableWidth = Math.max(1, layout.innerWidth - segGap * (layout.typeEntries.length - 1))
    for (let i = 0; i < layout.typeEntries.length; i++) {
      const entry = layout.typeEntries[i]!
      const segWidth =
        i === layout.typeEntries.length - 1 ? Math.max(0, layout.padX + layout.innerWidth - cursor) : Math.max(4, (entry.count / totalTyped) * usableWidth)
      svg.push(`<rect x="${num(cursor)}" y="${num(barY)}" width="${num(segWidth)}" height="${barHeight}" ${paint(TYPE_COLOR_KEY[entry.type], 'fill')}/>`)
      cursor += segWidth + segGap
    }
    svg.push('</g>')

    const legendY = barY + (layout.compact ? 18 : 22)
    const legendFont = layout.compact ? 9.5 : 10.5
    let lx = layout.padX
    const rightLimit = layout.width - layout.padX
    for (const entry of layout.typeEntries) {
      const text = `${TYPE_LABELS[entry.type][lang]} ${formatInt(entry.count)}`
      const itemW = 11 + measureText(text, legendFont)
      if (lx > layout.padX && lx + itemW > rightLimit) break
      svg.push(`<circle cx="${num(lx + 3.5)}" cy="${num(legendY - 3.5)}" r="3" ${paint(TYPE_COLOR_KEY[entry.type], 'fill')}/>`)
      svg.push(
        `<text x="${num(lx + 10)}" y="${num(legendY)}" ${paint('foreground', 'fill')} font-size="${legendFont}">${escapeXml(fitText(text, Math.max(12, rightLimit - lx - 10), legendFont))}</text>`,
      )
      lx += itemW + (layout.compact ? 10 : 16)
    }
    svg.push('</g>')
  }

  // Top packages list
  if (layout.showPackages) {
    svg.push(
      `<line x1="${num(layout.padX)}" y1="${num(layout.packagesDividerY)}" x2="${num(layout.width - layout.padX)}" y2="${num(layout.packagesDividerY)}" ${paint('grid', 'stroke', 'dev-divider')} stroke-width="1"/>`,
    )
    const sectionFont = layout.compact ? 10.5 : 11.5
    const sectionTitle = lang === 'zh' ? '热门作品' : 'Top Packages'
    const shownCount = layout.visiblePackages.length
    const sectionNote =
      profile.packageCount > shownCount
        ? lang === 'zh'
          ? `展示前 ${shownCount} / ${profile.packageCount}`
          : `Top ${shownCount} of ${profile.packageCount}`
        : lang === 'zh'
          ? '按下载量排序'
          : 'By downloads'
    svg.push(
      `<text x="${num(layout.padX)}" y="${num(layout.packagesHeaderY)}" ${paint('title', 'fill')} font-size="${sectionFont}" font-weight="600">${escapeXml(sectionTitle)}</text>`,
    )
    svg.push(
      `<text x="${num(layout.width - layout.padX)}" y="${num(layout.packagesHeaderY)}" text-anchor="end" ${paint('muted', 'fill')} font-size="${layout.compact ? 9 : 10}">${escapeXml(sectionNote)}</text>`,
    )

    const maxDownloads = Math.max(1, ...layout.visiblePackages.map((pkg) => pkg.downloads))
    const rowFont = layout.compact ? 10.5 : 12
    const statFont = layout.compact ? 10 : 11.5
    const deltaFont = layout.compact ? 9 : 10
    const showRowRating = showRating && layout.width >= 400 && layout.visiblePackages.some((pkg) => pkg.ratingAverage !== undefined)
    const showRowDelta =
      showDelta && layout.width >= 460 && layout.visiblePackages.some((pkg) => pkg.downloadDelta24h !== undefined && pkg.downloadDelta24h > 0)
    const showBar = layout.width >= 480
    const barWidth = showBar ? Math.min(84, Math.max(48, Math.round(layout.innerWidth * 0.14))) : 0

    // Compute fixed column boundaries across all rows so numbers, bars and ratings align vertically.
    let colRight = layout.width - layout.padX
    const deltaRightX = colRight
    const maxDeltaW = showRowDelta
      ? Math.max(
          ...layout.visiblePackages.map((pkg) =>
            pkg.downloadDelta24h && pkg.downloadDelta24h > 0 ? measureText(`+${formatInt(pkg.downloadDelta24h)}`, deltaFont) : 0,
          ),
        )
      : 0
    if (showRowDelta) colRight -= maxDeltaW + 8

    const dlRightX = colRight
    const maxDlW = Math.max(...layout.visiblePackages.map((pkg) => measureText(formatInt(pkg.downloads), statFont)))
    colRight -= maxDlW + 10

    const barX = showBar ? colRight - barWidth : colRight
    if (showBar) colRight = barX - 10

    const ratingRightX = colRight
    const ratingColW = showRowRating ? measureText('5.0', statFont - 0.5) + 16 : 0
    if (showRowRating) colRight -= ratingColW + 8

    const showIcons = options.icons === true
    const hasAnyIcon = showIcons && layout.visiblePackages.some((pkg) => hasValidPackageIcon(pkg, showIcons))
    const iconSize = layout.compact ? 14 : 16
    const iconX = layout.padX + (layout.compact ? 16 : 20)
    const rankX = layout.padX
    const dotX = hasAnyIcon ? iconX + iconSize / 2 : rankX + (layout.compact ? 18 : 22)
    const nameX = hasAnyIcon ? iconX + iconSize + (layout.compact ? 6 : 8) : dotX + (layout.compact ? 8 : 10)
    const availableNameW = Math.max(30, colRight - nameX - 4)

    for (let i = 0; i < layout.visiblePackages.length; i++) {
      const pkg = layout.visiblePackages[i]!
      const rowTop = layout.packagesListY + i * layout.packageRowHeight
      const rowMid = rowTop + layout.packageRowHeight / 2
      const textY = rowMid + rowFont * 0.35
      const dotColor: PaletteKey = pkg.type ? TYPE_COLOR_KEY[pkg.type] : 'downloads'
      const pkgHasIcon = hasValidPackageIcon(pkg, showIcons)
      svg.push(`<g data-package="${escapeXml(pkg.name)}">`)

      const pkgDisplayName = (lang === 'zh' ? pkg.displayNames?.zh : pkg.displayNames?.en) || pkg.displayName
      // Left: rank + package icon (drawn in chrome) or fallback category dot + package name
      svg.push(`<text x="${num(rankX)}" y="${num(textY)}" ${paint('muted', 'fill')} font-size="${layout.compact ? 9.5 : 10.5}">${i + 1}</text>`)
      if (!pkgHasIcon) {
        svg.push(`<circle cx="${num(dotX)}" cy="${num(rowMid)}" r="3" ${paint(dotColor, 'fill')}/>`)
      }
      svg.push(
        `<text x="${num(nameX)}" y="${num(textY)}" ${paint('title', 'fill')} font-size="${rowFont}">${escapeXml(fitText(pkgDisplayName, availableNameW, rowFont))}</text>`,
      )

      // Rating column
      if (showRowRating && pkg.ratingAverage !== undefined) {
        const ratingText = pkg.ratingAverage.toFixed(1)
        const ratingW = measureText(ratingText, statFont - 0.5)
        svg.push(
          `<text x="${num(ratingRightX)}" y="${num(textY)}" text-anchor="end" ${paint('foreground', 'fill')} font-size="${statFont - 0.5}">${ratingText}</text>`,
        )
        svg.push(`<path d="${starPath(ratingRightX - ratingW - 6, rowMid - 0.5, 4.2)}" ${paint('ratings', 'fill')}/>`)
      }

      // Proportional bar column
      if (showBar) {
        const by = rowMid - 2.5
        const ratio = Math.max(0.06, pkg.downloads / maxDownloads)
        const trackPaint = transparent ? `${paint('foreground', 'fill')} opacity="0.16"` : paint('track', 'fill')
        svg.push(`<rect x="${num(barX)}" y="${num(by)}" width="${num(barWidth)}" height="5" rx="2.5" ${trackPaint}/>`)
        svg.push(`<rect x="${num(barX)}" y="${num(by)}" width="${num(barWidth * ratio)}" height="5" rx="2.5" ${paint('downloads', 'fill')}/>`)
      }

      // Downloads column
      svg.push(
        `<text x="${num(dlRightX)}" y="${num(textY)}" text-anchor="end" ${paint('title', 'fill')} font-size="${statFont}" font-weight="600">${escapeXml(formatInt(pkg.downloads))}</text>`,
      )

      // 24h delta column
      if (showRowDelta && pkg.downloadDelta24h && pkg.downloadDelta24h > 0) {
        svg.push(
          `<text x="${num(deltaRightX)}" y="${num(textY)}" text-anchor="end" ${paint('positive', 'fill')} font-size="${deltaFont}">+${escapeXml(formatInt(pkg.downloadDelta24h))}</text>`,
        )
      }

      svg.push('</g>')
    }
  }

  // Footer
  if (layout.showFooter && profile.lastUpdated !== undefined) {
    const updatedFont = 9.5
    const updatedText = lang === 'zh' ? `最后更新：${dateTime(profile.lastUpdated)}` : `Last updated: ${dateTime(profile.lastUpdated)}`
    const ownerTag = `github.com/${profile.owner}`
    const updatedW = measureText(updatedText, updatedFont)
    const ownerW = measureText(ownerTag, updatedFont)
    if (layout.width >= 420 && ownerW + updatedW + 20 <= layout.innerWidth) {
      svg.push(`<text x="${num(layout.padX)}" y="${num(layout.footerY)}" ${paint('muted', 'fill')} font-size="${updatedFont}">${escapeXml(ownerTag)}</text>`)
    }
    svg.push(
      `<text data-updated="true" x="${num(layout.width - layout.padX)}" y="${num(layout.footerY)}" text-anchor="end" ${paint('muted', 'fill')} font-size="${updatedFont}">${escapeXml(updatedText)}</text>`,
    )
  }

  if (!bodyOnly) svg.push('</svg>')
  return svg.join('')
}
