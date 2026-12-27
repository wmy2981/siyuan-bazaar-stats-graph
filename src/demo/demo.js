;(() => {
  'use strict'

  /** Page copy for both UI languages; keys match the data-i18n attributes. */
  const messages = {
    en: {
      'meta.title': 'Bazaar Graph — SiYuan package chart builder',
      'meta.description': 'Build an embeddable SVG trend chart for any SiYuan bazaar package.',
      skip: 'Skip to chart builder',
      'brand.tag': 'SiYuan chart builder',
      'aria.site': 'Site',
      'aria.pageTheme': 'Page theme',
      'aria.pageLanguage': 'Page language',
      'pageTheme.auto': 'Follow system',
      'pageTheme.light': 'Light',
      'pageTheme.dark': 'Dark',
      'aria.copyUrl': 'Copy chart URL',
      'aria.copyHtml': 'Copy HTML image tag',
      'aria.copyMarkdown': 'Copy Markdown for README',
      'aria.copyJson': 'Copy structured JSON API URL',
      'nav.docs': 'API docs',
      'nav.source': 'Source',
      'hero.eyebrow': 'SVG chart builder',
      'hero.title1': 'Package history,',
      'hero.title2': 'ready to embed.',
      'hero.lede': 'Turn any SiYuan bazaar package into a live trend chart. Choose the metrics, range, and finish, then copy the code into your README.',
      'hero.note': 'Every chart is one static SVG you can paste straight into a README, with no scripts or keys.',
      'builder.title': 'Build the chart',
      'builder.note': 'The sample parameters are a good starting point.',
      'field.mode': 'Mode',
      'field.modeHint': 'Switch between a single package trend chart and a developer profile card.',
      'mode.chart': 'Package chart',
      'mode.developer': 'Developer card',
      'field.repo': 'Repository',
      'field.repoHint': 'owner/repo or a full GitHub URL',
      'field.repoError': 'Use a GitHub repository in owner/repo format.',
      'field.developer': 'Developer',
      'field.developerHint': 'GitHub username or profile URL, plus an optional display name',
      'field.developerError': 'Use a valid GitHub username or profile URL.',
      'field.displayNamePlaceholder': 'Optional display name',
      'field.layout': 'Layout',
      'field.layoutHint': 'Full card includes top packages; compact shows summary metrics only.',
      'layout.full': 'Full',
      'layout.compact': 'Compact',
      'field.limit': 'Top packages',
      'field.types': 'Package types',
      'field.typesHint': 'Leave all unchecked to include every category.',
      'type.plugins': 'Plugins',
      'type.themes': 'Themes',
      'type.widgets': 'Widgets',
      'type.icons': 'Icons',
      'type.templates': 'Templates',
      'field.metrics': 'Metrics',
      'field.metricsHint': 'Choose one or more. Downloads use the left axis; ratings use the right.',
      'metric.downloads': 'Downloads',
      'metric.rating': 'Rating',
      'metric.ratings': 'Ratings',
      'metrics.required': 'Keep at least one metric selected.',
      'field.range': 'Time range',
      'field.rangeHint': 'UTC dates. Leave one empty for an open-ended range.',
      'range.30d': '30 days',
      'range.90d': '90 days',
      'range.1y': '1 year',
      'range.all': 'All time',
      'range.custom': 'Custom',
      'field.start': 'Start',
      'field.end': 'End',
      'field.dateError': 'Start date must be on or before end date.',
      'field.appearance': 'Appearance',
      'field.appearanceHint': 'Chart theme, language, and output size.',
      'field.theme': 'Theme',
      'theme.auto': 'Auto',
      'theme.light': 'Light',
      'theme.dark': 'Dark',
      'theme.transparent': 'Transparent',
      'field.language': 'Chart language',
      'lang.auto': 'Auto (browser)',
      'lang.en': 'English',
      'lang.zh': '中文',
      'field.size': 'Size',
      'field.width': 'Width',
      'field.height': 'Height',
      'field.heightAuto': 'Auto',
      'field.details': 'Details',
      'field.detailsHint': 'Optional labels and chart marks. Area fill applies to downloads.',
      'field.sections': 'Card sections',
      'field.sectionsHint': 'Toggle optional sections on the developer card.',
      'toggle.title': 'Title',
      'toggle.avatar': 'Avatar',
      'toggle.icons': 'Icons',
      'toggle.legend': 'Legend',
      'toggle.grid': 'Grid',
      'toggle.area': 'Area fill',
      'toggle.rating': 'Rating',
      'toggle.delta': '24h delta',
      'toggle.types': 'Categories',
      'toggle.packages': 'Top list',
      'toggle.updated': 'Updated',
      'preview.title': 'Live preview',
      'preview.rendering': 'Rendering',
      'preview.ready': 'Ready',
      'preview.waitingState': 'Waiting',
      'preview.errorState': 'Failed',
      'preview.staleState': 'Stale data',
      'preview.open': 'Open SVG',
      'preview.waiting': 'Complete the repository to render a chart.',
      'preview.waitingDeveloper': 'Enter a GitHub username to render a developer card.',
      'preview.dates': 'Fix the dates to render a chart.',
      'preview.error': 'The chart could not be loaded.',
      'preview.caption': "The preview and snippets use this site's chart endpoint.",
      'embed.title': 'Embed code',
      'embed.note': 'Copy the chart URL or use a snippet. Chart style follows your choice in the builder.',
      'snippet.url': 'Link',
      'snippet.html': 'HTML',
      'snippet.markdown': 'Markdown',
      'snippet.json': 'JSON API',
      'action.copied': 'Copied',
      'action.copyFailed': 'Copy failed',
      'alt.chart': 'SiYuan bazaar package trends for {repo}',
      'alt.developer': 'SiYuan bazaar developer profile for {owner}',
      'footer.note': "Charts are cached for 30 minutes and refresh behind GitHub's image proxy.",
      'footer.data': 'Data from',
      'footer.source': 'GitHub repository',
    },
    zh: {
      'meta.title': 'Bazaar Graph — 思源集市包图表生成器',
      'meta.description': '为任意思源集市包生成可嵌入的 SVG 趋势图。',
      skip: '跳到图表生成器',
      'brand.tag': '思源图表生成器',
      'aria.site': '站点导航',
      'aria.pageTheme': '页面主题',
      'aria.pageLanguage': '页面语言',
      'pageTheme.auto': '跟随系统',
      'pageTheme.light': '浅色',
      'pageTheme.dark': '深色',
      'aria.copyUrl': '复制图表链接',
      'aria.copyHtml': '复制 HTML 图片标签',
      'aria.copyMarkdown': '复制 README Markdown',
      'aria.copyJson': '复制结构化 JSON API 链接',
      'nav.docs': '接口文档',
      'nav.source': '源码',
      'hero.eyebrow': 'SVG 图表生成器',
      'hero.title1': '把集市包的历史，',
      'hero.title2': '做成可嵌入的图。',
      'hero.lede': '为任意思源集市包生成实时趋势图。选择指标、时间范围和样式，再把代码复制到 README。',
      'hero.note': '每张图就是一份静态 SVG，粘进 README 即可显示，无需脚本或密钥。',
      'builder.title': '生成图表',
      'builder.note': '默认参数是一个不错的起点。',
      'field.mode': '模式',
      'field.modeHint': '在单包趋势图与开发者个人主页卡片之间切换。',
      'mode.chart': '单包趋势图',
      'mode.developer': '开发者卡片',
      'field.repo': '仓库',
      'field.repoHint': 'owner/repo 或完整 GitHub 链接',
      'field.repoError': '请使用 owner/repo 格式的 GitHub 仓库。',
      'field.developer': '开发者',
      'field.developerHint': 'GitHub 用户名或主页链接，可附带自定义展示名',
      'field.developerError': '请输入有效的 GitHub 用户名或主页链接。',
      'field.displayNamePlaceholder': '可选自定义名称',
      'field.layout': '布局',
      'field.layoutHint': '完整卡片包含热门作品榜，紧凑模式仅展示汇总统计。',
      'layout.full': '完整',
      'layout.compact': '紧凑',
      'field.limit': '热门作品数',
      'field.types': '包分类筛选',
      'field.typesHint': '不选表示包含全部分类。',
      'type.plugins': '插件',
      'type.themes': '主题',
      'type.widgets': '挂件',
      'type.icons': '图标',
      'type.templates': '模板',
      'field.metrics': '指标',
      'field.metricsHint': '可多选。下载量使用左轴，评分使用右轴。',
      'metric.downloads': '下载量',
      'metric.rating': '评分',
      'metric.ratings': '评分数',
      'metrics.required': '请至少保留一个指标。',
      'field.range': '时间范围',
      'field.rangeHint': '按 UTC 日期计算，可只填一端表示不设边界。',
      'range.30d': '30 天',
      'range.90d': '90 天',
      'range.1y': '1 年',
      'range.all': '全部',
      'range.custom': '自定义',
      'field.start': '开始',
      'field.end': '结束',
      'field.dateError': '开始日期不能晚于结束日期。',
      'field.appearance': '外观',
      'field.appearanceHint': '设置图表主题、语言和输出尺寸。',
      'field.theme': '主题',
      'theme.auto': '跟随系统',
      'theme.light': '浅色',
      'theme.dark': '深色',
      'theme.transparent': '透明',
      'field.language': '图表语言',
      'lang.auto': '跟随浏览器',
      'lang.en': 'English',
      'lang.zh': '中文',
      'field.size': '尺寸',
      'field.width': '宽度',
      'field.height': '高度',
      'field.heightAuto': '自动',
      'field.details': '细节',
      'field.detailsHint': '可选标题、图例与图表标记。面积填充仅作用于下载量。',
      'field.sections': '卡片区块',
      'field.sectionsHint': '控制开发者卡片上各区块的显示与隐藏。',
      'toggle.title': '标题',
      'toggle.avatar': '头像',
      'toggle.icons': '包图标',
      'toggle.legend': '图例',
      'toggle.grid': '网格',
      'toggle.area': '面积填充',
      'toggle.rating': '评分',
      'toggle.delta': '24h 增量',
      'toggle.types': '分类分布',
      'toggle.packages': '热门列表',
      'toggle.updated': '更新时间',
      'preview.title': '实时预览',
      'preview.rendering': '渲染中',
      'preview.ready': '已就绪',
      'preview.waitingState': '等待输入',
      'preview.errorState': '加载失败',
      'preview.staleState': '陈旧数据',
      'preview.open': '打开 SVG',
      'preview.waiting': '填写仓库后即可渲染图表。',
      'preview.waitingDeveloper': '填写 GitHub 用户名后即可渲染开发者卡片。',
      'preview.dates': '请先修正日期范围。',
      'preview.error': '图表加载失败。',
      'preview.caption': '预览与代码使用本站的图表接口。',
      'embed.title': '嵌入代码',
      'embed.note': '可以直接复制图表链接，或使用下方片段。图表样式跟随上方的设置。',
      'snippet.url': 'Link',
      'snippet.html': 'HTML',
      'snippet.markdown': 'Markdown',
      'snippet.json': 'JSON API',
      'action.copied': '已复制',
      'action.copyFailed': '复制失败',
      'alt.chart': '{repo} 的思源集市包趋势',
      'alt.developer': '{owner} 的思源集市开发者主页卡片',
      'footer.note': '图表缓存 30 分钟，并通过 GitHub 图片代理自动刷新。',
      'footer.data': '数据来自',
      'footer.source': 'GitHub 仓库',
    },
  }

  /** Page theme and language, resolved before the first paint where possible. */
  const THEME_STORAGE_KEY = 'siyuan-bazaar-page-theme'
  const PAGE_THEME_MODES = ['auto', 'light', 'dark']
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)')
  const form = document.querySelector('#chart-form')
  // The script is inlined into every page build; leave early if the form is absent.
  if (!form) return

  /** Element handles are resolved once; the builder markup is static. */
  const repoInput = document.querySelector('#repo')
  const repoError = document.querySelector('#repo-error')
  const dateError = document.querySelector('#date-error')
  const startInput = document.querySelector('#start')
  const endInput = document.querySelector('#end')
  const customDates = document.querySelector('#custom-dates')
  const langSelect = document.querySelector('#lang')
  const widthInput = document.querySelector('#width')
  const heightInput = document.querySelector('#height')
  const chartPreview = document.querySelector('#chart-preview')
  const previewEmpty = document.querySelector('#preview-empty')
  const plotStage = document.querySelector('#plot-stage')
  const plotEndpoint = document.querySelector('#plot-endpoint')
  const openChart = document.querySelector('#open-chart')
  const renderState = document.querySelector('#render-state')
  const renderLabel = document.querySelector('#render-label')
  const liveStatus = document.querySelector('#live-status')
  const pageLanguageButtons = [...document.querySelectorAll('[data-page-lang]')]
  const pageThemeButtons = [...document.querySelectorAll('button[data-page-theme-mode]')]
  const pageThemeMeta = document.querySelector('meta[name="theme-color"]')
  const metricInputs = [...form.querySelectorAll('input[name="metrics"]')]
  const rangeInputs = [...form.querySelectorAll('input[name="range"]')]
  const themeInputs = [...form.querySelectorAll('input[name="theme"]')]
  const modeInputs = [...form.querySelectorAll('input[name="mode"]')]
  const layoutInputs = [...form.querySelectorAll('input[name="layout"]')]
  const devTypeInputs = [...form.querySelectorAll('input[name="devTypes"]')]
  const devOwnerInput = document.querySelector('#dev-owner')
  const devOwnerError = document.querySelector('#dev-owner-error')
  const devNameInput = document.querySelector('#dev-name')
  const devLimitInput = document.querySelector('#dev-limit')
  const devLimitWrap = document.querySelector('#dev-limit-wrap')
  const modeRows = [...document.querySelectorAll('[data-mode-only]')]
  const copyButtons = [...document.querySelectorAll('[data-copy-key]')]
  const codeElements = {
    url: document.querySelector('#code-url'),
    html: document.querySelector('#code-html'),
    markdown: document.querySelector('#code-markdown'),
    json: document.querySelector('#code-json'),
  }
  const metricOrder = ['downloads', 'rating', 'ratings']
  const typeOrder = ['plugins', 'themes', 'widgets', 'icons', 'templates']
  /** Endpoint defaults; a value that matches one is dropped from a shared URL. */
  const defaults = { width: 800, height: 400 }
  const devDefaults = { width: 540, limit: 5 }
  const savedSizes = {
    chart: { width: '800', height: '400' },
    developer: { width: '540', height: '' },
  }

  /** Mutable UI state: language, theme, debounce timer and the in-flight preview request. */
  let pageLang = detectPageLanguage()
  let pageThemeMode = PAGE_THEME_MODES.includes(document.documentElement.dataset.pageThemeMode) ? document.documentElement.dataset.pageThemeMode : 'auto'
  let activeMode = 'chart'
  let repoTouched = false
  let ownerTouched = false
  let updateTimer
  let previewController
  let previewObjectUrl
  let previewRequest = 0
  let metricsNoticeShown = false

  /** Sliding-thumb switch groups; refreshed whenever a selection or layout changes. */
  const switchGroups = []

  /** Re-align every thumb; safe to call before the groups are set up. */
  function refreshSwitchThumbs() {
    for (const group of switchGroups) group.refresh()
  }

  /**
   * Give one switch group a sliding thumb and drag-to-switch behaviour.
   *
   * CSS paints the thumb; this code only measures the selected item and moves
   * the thumb over it, so one visual language covers the top-bar theme and
   * language switches and the range and theme segmented groups. A drag moves
   * the thumb with the pointer (transition off) and snaps to the nearest item
   * on release, activating it through the group's own callback so click,
   * keyboard and radio semantics stay exactly as they were.
   */
  function createSwitchThumb(group, items, isSelected, activate) {
    if (!group || items.length < 2) return null
    const thumb = document.createElement('span')
    thumb.className = 'switch-thumb'
    thumb.setAttribute('aria-hidden', 'true')
    group.prepend(thumb)
    group.classList.add('has-thumb')

    /** Place the thumb over one item, in the group's padding box. */
    function place(item) {
      const groupRect = group.getBoundingClientRect()
      const rect = item.getBoundingClientRect()
      thumb.style.width = `${rect.width}px`
      thumb.style.height = `${rect.height}px`
      thumb.style.transform = `translate(${rect.left - groupRect.left - group.clientLeft}px, ${rect.top - groupRect.top - group.clientTop}px)`
    }

    function refresh() {
      const selected = items.find(isSelected)
      thumb.style.opacity = selected ? '1' : '0'
      if (selected) place(selected)
    }

    let drag
    let target
    let swallowClick = false

    group.addEventListener('pointerdown', (event) => {
      const selected = items.find(isSelected)
      if (!selected || event.isPrimary === false) return
      if (event.pointerType === 'mouse' && event.button !== 0) return
      const rect = selected.getBoundingClientRect()
      // A drag starts on the thumb itself; anywhere else stays a plain click.
      if (event.clientX < rect.left || event.clientX > rect.right) return
      const groupRect = group.getBoundingClientRect()
      drag = {
        id: event.pointerId,
        startX: event.clientX,
        left: rect.left - groupRect.left - group.clientLeft,
        top: rect.top - groupRect.top - group.clientTop,
        width: rect.width,
        rowTop: rect.top,
        groupRect,
        moved: false,
        candidate: selected,
      }
      // While the thumb travels, the item under it is painted as the selection
      // so its text and icon stay readable against the thumb.
      target = selected
      target.classList.add('is-drag-target')
      try {
        group.setPointerCapture(event.pointerId)
      } catch {
        // Capture is an optimisation; the drag still works without it.
      }
    })

    group.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.id) return
      const dx = event.clientX - drag.startX
      if (!drag.moved && Math.abs(dx) < 4) return
      if (!drag.moved) {
        drag.moved = true
        group.classList.add('is-dragging')
      }
      const first = items[0].getBoundingClientRect()
      const last = items[items.length - 1].getBoundingClientRect()
      const min = first.left - drag.groupRect.left - group.clientLeft
      const max = last.right - drag.groupRect.left - group.clientLeft - drag.width
      const left = Math.min(max, Math.max(min, drag.left + dx))
      thumb.style.transform = `translate(${left}px, ${drag.top}px)`
      // Snap to the nearest item on the thumb's own row: a wrapped group has
      // several rows and the pointer only travels horizontally.
      let best = drag.candidate
      let bestDistance = Infinity
      for (const item of items) {
        const rect = item.getBoundingClientRect()
        if (Math.abs(rect.top - drag.rowTop) > 2) continue
        const distance = Math.abs(rect.left + rect.width / 2 - event.clientX)
        if (distance < bestDistance) {
          bestDistance = distance
          best = item
        }
      }
      drag.candidate = best
      if (best !== target) {
        target?.classList.remove('is-drag-target')
        target = best
        target.classList.add('is-drag-target')
      }
    })

    function settle() {
      drag = undefined
      target?.classList.remove('is-drag-target')
      target = undefined
      group.classList.remove('is-dragging')
      refresh()
    }

    group.addEventListener('pointerup', (event) => {
      if (!drag || event.pointerId !== drag.id) return
      const { moved, candidate } = drag
      settle()
      if (!moved) return
      // The release still produces a native click on the item under the
      // pointer; swallow that trusted click once. Programmatic activation
      // below is untrusted, so it passes through.
      swallowClick = true
      setTimeout(() => {
        swallowClick = false
      }, 350)
      activate(candidate)
      refresh()
    })

    group.addEventListener('pointercancel', (event) => {
      if (!drag || event.pointerId !== drag.id) return
      settle()
    })

    group.addEventListener(
      'click',
      (event) => {
        if (swallowClick && event.isTrusted) {
          swallowClick = false
          event.preventDefault()
          event.stopPropagation()
        }
      },
      true,
    )
    group.addEventListener('change', refresh)
    group.addEventListener('click', refresh)

    refresh()
    return { refresh }
  }

  /** Wire the four switch groups: top-bar theme/language, range/theme segments. */
  function setupSwitchGroups() {
    const add = (group, items, isSelected, activate) => {
      const control = createSwitchThumb(group, items, isSelected, activate)
      if (control) switchGroups.push(control)
    }
    add(
      pageThemeButtons[0]?.parentElement,
      pageThemeButtons,
      (button) => button.getAttribute('aria-pressed') === 'true',
      (button) => applyPageTheme(button.dataset.pageThemeMode, true),
    )
    add(
      pageLanguageButtons[0]?.parentElement,
      pageLanguageButtons,
      (button) => button.getAttribute('aria-pressed') === 'true',
      (button) => {
        if (button.dataset.pageLang !== pageLang) applyLanguage(button.dataset.pageLang)
      },
    )
    for (const group of document.querySelectorAll('.segmented')) {
      const labels = [...group.querySelectorAll('.segment')]
      add(
        group,
        labels,
        (label) => Boolean(label.querySelector('input')?.checked),
        (label) => {
          const input = label.querySelector('input')
          if (!input || input.checked) return
          input.checked = true
          input.dispatchEvent(new Event('change', { bubbles: true }))
        },
      )
    }
  }

  /** Pick Chinese when the browser's first language preference is Chinese. */
  function detectPageLanguage() {
    const preferred = navigator.languages?.[0] || navigator.language || 'en'
    return /^zh\b/i.test(preferred) ? 'zh' : 'en'
  }

  /** Apply a theme to the document and optionally persist the choice. */
  function applyPageTheme(mode, persist = false) {
    pageThemeMode = PAGE_THEME_MODES.includes(mode) ? mode : 'auto'
    const resolved = pageThemeMode === 'auto' ? (systemDark.matches ? 'dark' : 'light') : pageThemeMode
    document.documentElement.dataset.pageThemeMode = pageThemeMode
    document.documentElement.dataset.colorMode = resolved
    pageThemeMeta?.setAttribute('content', resolved === 'dark' ? '#080808' : '#edf2ee')
    for (const button of pageThemeButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.pageThemeMode === pageThemeMode))
    }
    if (persist) {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, pageThemeMode)
      } catch {}
    }
    refreshSwitchThumbs()
  }

  /** Look up a message and substitute its {placeholders}. */
  function t(key, values) {
    let message = messages[pageLang][key] ?? messages.en[key] ?? key
    if (values) {
      for (const [name, value] of Object.entries(values)) {
        message = message.replaceAll(`{${name}}`, String(value))
      }
    }
    return message
  }

  /** Accept owner/repo, a GitHub URL or an ssh remote and normalise it. */
  function normalizeRepo(raw) {
    let value = raw.trim()
    if (!value) return null
    value = value.replace(/^git@github\.com:/i, '')
    value = value.replace(/^https?:\/\/(?:www\.)?github\.com\//i, '')
    value = value.replace(/^github\.com\//i, '')
    value = value
      .split(/[?#]/, 1)[0]
      .replace(/\/+$/, '')
      .replace(/\.git$/i, '')
    const match = /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9_.-]{1,100})$/.exec(value)
    return match ? `${match[1]}/${match[2]}` : null
  }

  /** Accept a GitHub username, @handle or profile URL and return the owner slug. */
  function normalizeOwner(raw) {
    let value = String(raw ?? '').trim()
    if (!value) return null
    value = value.replace(/^@+/, '')
    value = value.replace(/^https?:\/\/(?:www\.)?github\.com\//i, '')
    value = value.replace(/^github\.com\//i, '')
    value = value.split(/[/?#]/, 1)[0]
    const match = /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))$/.exec(value)
    return match ? match[1] : null
  }

  function currentMode() {
    return selectedValue(modeInputs) === 'developer' ? 'developer' : 'chart'
  }

  function syncMode(switched = false) {
    const mode = currentMode()
    if (switched && mode !== activeMode) {
      savedSizes[activeMode] = { width: widthInput.value, height: heightInput.value }
      activeMode = mode
      widthInput.value = savedSizes[mode].width
      heightInput.value = savedSizes[mode].height
    } else {
      activeMode = mode
    }
    for (const row of modeRows) {
      row.hidden = row.dataset.modeOnly !== mode
    }
    if (heightInput) {
      heightInput.min = mode === 'developer' ? '140' : '200'
      heightInput.placeholder = mode === 'developer' ? t('field.heightAuto') : ''
    }
    if (devLimitWrap) {
      devLimitWrap.hidden = selectedValue(layoutInputs) === 'compact'
    }
    refreshSwitchThumbs()
  }

  /** Return the checked metrics in a fixed order so the legend never jumps. */
  function selectedMetrics() {
    const selected = new Set(metricInputs.filter((input) => input.checked).map((input) => input.value))
    return metricOrder.filter((metric) => selected.has(metric))
  }

  /** Read the checked value of a radio group. */
  function selectedValue(inputs) {
    return inputs.find((input) => input.checked)?.value
  }

  /** Round and clamp a number input into its allowed range. */
  function clampInteger(input, fallback, min, max) {
    const value = Number(input.value)
    if (!Number.isFinite(value)) return fallback
    return Math.min(max, Math.max(min, Math.round(value)))
  }

  /** ISO date N days ago in UTC, used to seed the custom range. */
  function utcDate(daysAgo = 0) {
    const date = new Date()
    date.setUTCDate(date.getUTCDate() - daysAgo)
    return date.toISOString().slice(0, 10)
  }

  /** Show the date fields only for the custom range and seed them once. */
  function syncCustomDates() {
    const custom = selectedValue(rangeInputs) === 'custom'
    customDates.hidden = !custom
    if (custom && !startInput.value && !endInput.value) {
      startInput.value = utcDate(90)
      endInput.value = utcDate()
    }
    if (!custom) {
      dateError.hidden = true
      dateError.textContent = ''
    }
  }

  /** Reflect the preview state in the status pill and its label. */
  function setRenderState(kind) {
    renderState.classList.toggle('is-ready', kind === 'ready')
    renderState.classList.toggle('is-error', kind === 'error')
    renderState.classList.toggle('is-loading', kind === 'loading')
    const labels = {
      loading: 'preview.rendering',
      ready: 'preview.ready',
      waiting: 'preview.waitingState',
      error: 'preview.errorState',
      stale: 'preview.staleState',
    }
    renderLabel.textContent = t(labels[kind])
  }

  /** Mark the preview as busy while a chart request is in flight. */
  function setLoading() {
    plotStage.classList.add('is-loading')
    plotStage.setAttribute('aria-busy', 'true')
    setRenderState('loading')
  }

  /** Drop the preview and its object URL, then show the error state. */
  function setPreviewError() {
    previewController?.abort()
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl)
    previewObjectUrl = undefined
    plotStage.classList.remove('is-loading')
    plotStage.setAttribute('aria-busy', 'false')
    chartPreview.hidden = true
    chartPreview.removeAttribute('src')
    previewEmpty.textContent = t('preview.error')
    previewEmpty.hidden = false
    setRenderState('error')
  }

  /** Clear the preview and the snippets until the form yields a valid URL. */
  function setEmpty(message, placeholder = '/api/chart/{owner}/{repo}') {
    previewController?.abort()
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl)
    previewObjectUrl = undefined
    plotStage.classList.remove('is-loading')
    plotStage.setAttribute('aria-busy', 'false')
    chartPreview.hidden = true
    chartPreview.removeAttribute('src')
    previewEmpty.textContent = message
    previewEmpty.hidden = false
    openChart.removeAttribute('href')
    openChart.setAttribute('aria-disabled', 'true')
    plotEndpoint.textContent = placeholder
    setRenderState('waiting')
    setSnippets('', '', defaults.width, defaults.height)
  }

  /** Fill the copyable snippets, keeping the markup highlighted. */
  function setSnippets(url, alt, width, height, jsonUrl = '') {
    if (!url) {
      for (const code of Object.values(codeElements)) if (code) code.textContent = ''
      for (const button of copyButtons) button.disabled = true
      return
    }
    codeElements.url.textContent = url
    // Raw values: paintTokens() escapes every non-token slice exactly once, so an
    // ampersand in the query string stays a single "&" in the copied snippet.
    const heightAttr = height ? `\n  height="${height}"` : ''
    codeElements.html.innerHTML = highlightHtml(`<img\n  src="${url}"\n  alt="${alt}"\n  width="${width}"${heightAttr}\n>`)
    codeElements.markdown.innerHTML = highlightMarkdown(`![${alt}](${url})`)
    if (codeElements.json) codeElements.json.textContent = jsonUrl
    for (const button of copyButtons) button.disabled = false
  }

  /** Minimal tokenisers: only the parts that matter for these two snippets. */
  const HTML_TOKENS = /(<\/?)([A-Za-z][\w:-]*)|([A-Za-z_:][\w:.-]*)(\s*=\s*)("[^"]*"|'[^']*')|(\/?>)/g
  const MARKDOWN_TOKENS = /(!?\[)([^\]]*)(\]\()([^)]*)(\))/g

  /** Walk the pattern and escape everything that is not a token. */
  function paintTokens(source, pattern, render) {
    let html = ''
    let index = 0
    for (const match of source.matchAll(pattern)) {
      html += escapeHtml(source.slice(index, match.index)) + render(match)
      index = match.index + match[0].length
    }
    return html + escapeHtml(source.slice(index))
  }

  /** Wrap one token in its highlight span. */
  function token(name, text) {
    return `<span class="tok-${name}">${escapeHtml(text)}</span>`
  }

  /** Highlight tags, attribute names and quoted values. */
  function highlightHtml(source) {
    return paintTokens(source, HTML_TOKENS, (match) => {
      if (match[2] !== undefined) return token('punct', match[1]) + token('tag', match[2])
      if (match[3] !== undefined) return token('attr', match[3]) + token('punct', match[4]) + token('string', match[5])
      return token('punct', match[6])
    })
  }

  /** Highlight the image syntax used by a README snippet. */
  function highlightMarkdown(source) {
    return paintTokens(
      source,
      MARKDOWN_TOKENS,
      (match) => token('punct', match[1]) + escapeHtml(match[2]) + token('punct', match[3]) + token('url', match[4]) + token('punct', match[5]),
    )
  }

  /** Escape text before it is written through innerHTML. */
  function escapeHtml(value) {
    return String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  }

  /**
   * Build the chart URL from the form.
   *
   * Parameters that equal the endpoint defaults are dropped to keep shared links
   * short; the language is always written because the chart cannot infer it.
   */
  function buildUrl(repo) {
    const metrics = selectedMetrics()
    const range = selectedValue(rangeInputs)
    const theme = selectedValue(themeInputs)
    const width = clampInteger(widthInput, defaults.width, 320, 1600)
    const height = clampInteger(heightInput, defaults.height, 200, 1000)
    const params = new URLSearchParams()
    params.set('metrics', metrics.join(','))
    if (range === 'custom') {
      if (startInput.value) params.set('start', startInput.value)
      if (endInput.value) params.set('end', endInput.value)
    } else {
      params.set('range', range)
    }
    if (form.elements.area.checked) params.set('area', 'true')
    if (theme !== 'auto') params.set('theme', theme)
    if (width !== defaults.width) params.set('width', String(width))
    if (height !== defaults.height) params.set('height', String(height))
    if (!form.elements.title.checked) params.set('title', 'false')
    if (!form.elements.legend.checked) params.set('legend', 'false')
    if (!form.elements.grid.checked) params.set('grid', 'false')
    params.set('lang', langSelect.value)
    const path = repo.split('/').map(encodeURIComponent).join('/')
    return `${location.origin}/api/chart/${path}?${params.toString().replaceAll('%2C', ',')}`
  }

  /** Build the structured JSON data URL for a package chart. */
  function buildChartDataUrl(repo) {
    const range = selectedValue(rangeInputs)
    const params = new URLSearchParams()
    if (range === 'custom') {
      if (startInput.value) params.set('start', startInput.value)
      if (endInput.value) params.set('end', endInput.value)
    } else if (range && range !== 'all') {
      params.set('range', range)
    }
    if (langSelect.value && langSelect.value !== 'auto') params.set('lang', langSelect.value)
    const path = repo.split('/').map(encodeURIComponent).join('/')
    const query = params.toString().replaceAll('%2C', ',')
    return `${location.origin}/api/data/chart/${path}${query ? `?${query}` : ''}`
  }

  /** Build the structured JSON data URL for a developer profile. */
  function buildDeveloperDataUrl(owner) {
    const selectedTypes = new Set(devTypeInputs.filter((input) => input.checked).map((input) => input.value))
    const types = typeOrder.filter((item) => selectedTypes.has(item))
    const params = new URLSearchParams()
    if (types.length) params.set('type', types.join(','))
    if (langSelect.value && langSelect.value !== 'auto') params.set('lang', langSelect.value)
    const query = params.toString().replaceAll('%2C', ',')
    return `${location.origin}/api/data/developer/${encodeURIComponent(owner)}${query ? `?${query}` : ''}`
  }

  /** Build the developer profile card URL from the form. */
  function buildDeveloperUrl(owner) {
    const layout = selectedValue(layoutInputs) || 'full'
    const theme = selectedValue(themeInputs)
    const width = clampInteger(widthInput, devDefaults.width, 320, 1600)
    const rawHeight = heightInput.value.trim()
    const height = rawHeight ? clampInteger(heightInput, 320, 140, 1000) : undefined
    const limit = devLimitInput ? clampInteger(devLimitInput, devDefaults.limit, 1, 10) : devDefaults.limit
    const selectedTypes = new Set(devTypeInputs.filter((input) => input.checked).map((input) => input.value))
    const types = typeOrder.filter((item) => selectedTypes.has(item))
    const hide = []
    if (form.elements.devAvatar && !form.elements.devAvatar.checked) hide.push('avatar')
    if (form.elements.devRating && !form.elements.devRating.checked) hide.push('rating')
    if (form.elements.devDelta && !form.elements.devDelta.checked) hide.push('delta')
    if (form.elements.devTypesSection && !form.elements.devTypesSection.checked) hide.push('types')
    if (form.elements.devPackages && !form.elements.devPackages.checked) hide.push('packages')
    const displayName = devNameInput?.value.trim() || ''

    const params = new URLSearchParams()
    if (layout !== 'full') params.set('layout', layout)
    if (types.length) params.set('type', types.join(','))
    if (layout === 'full' && limit !== devDefaults.limit) params.set('limit', String(limit))
    if (hide.length) params.set('hide', hide.join(','))
    if (displayName) params.set('name', displayName)
    if (form.elements.devIcons?.checked) params.set('icons', 'true')
    if (theme !== 'auto') params.set('theme', theme)
    if (width !== devDefaults.width) params.set('width', String(width))
    if (height !== undefined) params.set('height', String(height))
    if (form.elements.devTitle && !form.elements.devTitle.checked) params.set('title', 'false')
    if (form.elements.devUpdated && !form.elements.devUpdated.checked) params.set('updated', 'false')
    params.set('lang', langSelect.value)
    return {
      url: `${location.origin}/api/developer/${encodeURIComponent(owner)}?${params.toString().replaceAll('%2C', ',')}`,
      width,
      height,
    }
  }

  /** Point the preview at a URL and start loading it. */
  function updatePreview(url, alt, width, height, endpointLabel) {
    plotEndpoint.textContent = endpointLabel
    openChart.href = url
    openChart.removeAttribute('aria-disabled')
    previewEmpty.hidden = true
    chartPreview.hidden = false
    chartPreview.alt = alt
    chartPreview.width = width
    if (height) chartPreview.height = height
    else chartPreview.removeAttribute('height')
    setLoading()
    loadPreview(url)
  }

  /**
   * Fetch the preview SVG.
   *
   * Object URLs are revoked on every new request, and responses arriving after a
   * newer request has started are ignored so the preview never flickers backwards.
   */
  async function loadPreview(url) {
    const request = ++previewRequest
    previewController?.abort()
    previewController = new AbortController()
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl)
    previewObjectUrl = undefined
    try {
      const response = await fetch(url, { signal: previewController.signal })
      const status = response.headers.get('X-Chart-Status')
      const body = await response.blob()
      if (request !== previewRequest) return
      if (!response.ok || !['ok', 'error', 'stale'].includes(status) || !body.type.includes('image/svg+xml')) {
        setPreviewError()
        return
      }
      previewObjectUrl = URL.createObjectURL(body)
      chartPreview.dataset.chartStatus = status
      chartPreview.src = previewObjectUrl
    } catch (error) {
      if (error.name !== 'AbortError' && request === previewRequest) setPreviewError()
    }
  }

  /**
   * Recompute the URL and the snippets after a change.
   *
   * Invalid input short-circuits to an empty state instead of requesting a chart:
   * an unparseable repository or inverted dates would only produce an error SVG.
   */
  function update() {
    clearTimeout(updateTimer)
    if (currentMode() === 'developer') {
      const owner = normalizeOwner(devOwnerInput?.value)
      const ownerInvalid = ownerTouched && !owner
      if (devOwnerError) {
        devOwnerError.hidden = !ownerInvalid
        devOwnerError.textContent = ownerInvalid ? t('field.developerError') : ''
      }
      devOwnerInput?.setAttribute('aria-invalid', String(ownerInvalid))
      if (!owner) {
        setEmpty(t('preview.waitingDeveloper'), '/api/developer/{owner}')
        return
      }
      const { url, width, height } = buildDeveloperUrl(owner)
      const jsonUrl = buildDeveloperDataUrl(owner)
      const alt = t('alt.developer', { owner })
      setSnippets(url, alt, width, height, jsonUrl)
      updatePreview(url, alt, width, height, `/api/developer/${owner}`)
      return
    }

    const repo = normalizeRepo(repoInput.value)
    const repoInvalid = repoTouched && !repo
    repoError.hidden = !repoInvalid
    repoError.textContent = repoInvalid ? t('field.repoError') : ''
    repoInput.setAttribute('aria-invalid', String(repoInvalid))

    const custom = selectedValue(rangeInputs) === 'custom'
    const datesInverted = custom && startInput.value && endInput.value && startInput.value > endInput.value
    dateError.hidden = !datesInverted
    dateError.textContent = datesInverted ? t('field.dateError') : ''
    startInput.setAttribute('aria-invalid', String(datesInverted))
    endInput.setAttribute('aria-invalid', String(datesInverted))

    if (datesInverted) {
      setEmpty(t('preview.dates'))
      return
    }
    if (!repo) {
      setEmpty(t('preview.waiting'))
      return
    }

    const width = clampInteger(widthInput, defaults.width, 320, 1600)
    const height = clampInteger(heightInput, defaults.height, 200, 1000)
    const url = buildUrl(repo)
    const jsonUrl = buildChartDataUrl(repo)
    const alt = t('alt.chart', { repo })
    setSnippets(url, alt, width, height, jsonUrl)
    updatePreview(url, alt, width, height, `/api/chart/${repo}`)
  }

  /**
   * Debounce form input. Typing a repository would otherwise fire one request per
   * keystroke, and every miss costs an upstream fetch.
   */
  function scheduleUpdate() {
    clearTimeout(updateTimer)
    updateTimer = setTimeout(update, 220)
  }

  /** Clamp a number input in place on blur. */
  function clampNumberInput(input, fallback, min, max) {
    const value = Number(input.value)
    if (!Number.isFinite(value)) {
      input.value = String(fallback)
    } else {
      input.value = String(Math.min(max, Math.max(min, Math.round(value))))
    }
  }

  /** Clipboard API, with a textarea fallback for non-secure contexts. */
  async function writeClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return
    }
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.append(textarea)
    textarea.select()
    const copied = document.execCommand('copy')
    textarea.remove()
    if (!copied) throw new Error('Clipboard write failed')
  }

  /** Restore a copy button's label after the confirmation state. */
  function resetCopyButton(button) {
    clearTimeout(button.copyTimer)
    button.classList.remove('is-copied')
    const label = t(button.dataset.i18nAriaLabel)
    button.setAttribute('aria-label', label)
    button.setAttribute('title', label)
  }

  /** Show the copied or failed state on a copy button. */
  function flashCopyButton(button, key) {
    clearTimeout(button.copyTimer)
    button.classList.toggle('is-copied', key === 'action.copied')
    button.setAttribute('aria-label', t(key))
    button.setAttribute('title', t(key))
    if (key === 'action.copied') {
      button.copyTimer = setTimeout(() => resetCopyButton(button), 1700)
    }
  }

  /** Swap every translated string, then re-render the snippets. */
  function applyLanguage(language) {
    pageLang = language
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en'
    document.title = t('meta.title')
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('meta.description'))

    for (const element of document.querySelectorAll('[data-i18n]')) {
      element.textContent = t(element.dataset.i18n)
    }
    for (const element of document.querySelectorAll('[data-i18n-placeholder]')) {
      element.setAttribute('placeholder', t(element.dataset.i18nPlaceholder))
    }
    for (const element of document.querySelectorAll('[data-i18n-aria-label]')) {
      element.setAttribute('aria-label', t(element.dataset.i18nAriaLabel))
    }
    for (const element of document.querySelectorAll('[data-i18n-title]')) {
      element.setAttribute('title', t(element.dataset.i18nTitle))
    }
    for (const button of pageLanguageButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.pageLang === language))
    }
    for (const button of copyButtons) resetCopyButton(button)
    if (repoTouched) {
      repoError.textContent = normalizeRepo(repoInput.value) ? '' : t('field.repoError')
    }
    if (ownerTouched && devOwnerError) {
      devOwnerError.textContent = normalizeOwner(devOwnerInput?.value) ? '' : t('field.developerError')
    }
    if (!dateError.hidden) dateError.textContent = t('field.dateError')
    if (heightInput && currentMode() === 'developer') heightInput.placeholder = t('field.heightAuto')
    // Translated labels change item widths, so re-measure before painting.
    refreshSwitchThumbs()
    update()
  }

  for (const button of pageLanguageButtons) {
    button.addEventListener('click', () => {
      if (button.dataset.pageLang !== pageLang) applyLanguage(button.dataset.pageLang)
    })
  }

  for (const button of pageThemeButtons) {
    button.addEventListener('click', () => applyPageTheme(button.dataset.pageThemeMode, true))
  }

  systemDark.addEventListener('change', () => {
    if (pageThemeMode === 'auto') applyPageTheme('auto')
  })

  repoInput.addEventListener('blur', () => {
    repoTouched = true
    const repo = normalizeRepo(repoInput.value)
    if (repo) repoInput.value = repo
    update()
  })

  devOwnerInput?.addEventListener('blur', () => {
    ownerTouched = true
    const owner = normalizeOwner(devOwnerInput.value)
    if (owner) devOwnerInput.value = owner
    update()
  })

  devLimitInput?.addEventListener('blur', () => {
    clampNumberInput(devLimitInput, devDefaults.limit, 1, 10)
    update()
  })

  startInput.addEventListener('blur', () => {
    if (startInput.value && endInput.value && startInput.value > endInput.value) update()
  })

  for (const input of [widthInput, heightInput]) {
    input.addEventListener('blur', () => {
      if (currentMode() === 'developer') {
        if (input === widthInput) clampNumberInput(input, devDefaults.width, 320, 1600)
        else if (input.value.trim()) clampNumberInput(input, 320, 140, 1000)
      } else {
        clampNumberInput(input, input === widthInput ? defaults.width : defaults.height, input === widthInput ? 320 : 200, input === widthInput ? 1600 : 1000)
      }
      update()
    })
  }

  form.addEventListener('input', (event) => {
    if (event.target.name === 'mode') {
      syncMode(true)
      update()
      return
    }
    if (event.target.name === 'layout') syncMode(false)
    if (event.target.name === 'metrics' && !metricInputs.some((input) => input.checked)) {
      event.target.checked = true
      if (!metricsNoticeShown) {
        metricsNoticeShown = true
        liveStatus.textContent = t('metrics.required')
      }
    }
    if (event.target.name === 'range') syncCustomDates()
    if (event.target.name === 'repo') {
      if (repoTouched) repoError.hidden = Boolean(normalizeRepo(repoInput.value))
    }
    if (event.target.name === 'devOwner') {
      if (ownerTouched && devOwnerError) devOwnerError.hidden = Boolean(normalizeOwner(devOwnerInput.value))
    }
    scheduleUpdate()
  })

  form.addEventListener('change', (event) => {
    if (event.target.name === 'mode') {
      syncMode(true)
      update()
      return
    }
    if (event.target.name === 'layout') syncMode(false)
    if (event.target.name === 'range') syncCustomDates()
    scheduleUpdate()
  })

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (currentMode() === 'developer') devOwnerInput?.blur()
    else repoInput.blur()
    update()
  })

  chartPreview.addEventListener('load', () => {
    plotStage.classList.remove('is-loading')
    plotStage.setAttribute('aria-busy', 'false')
    previewEmpty.hidden = true
    chartPreview.hidden = false
    setRenderState(chartPreview.dataset.chartStatus === 'stale' ? 'stale' : chartPreview.dataset.chartStatus === 'error' ? 'error' : 'ready')
  })

  chartPreview.addEventListener('error', setPreviewError)

  openChart.addEventListener('click', (event) => {
    if (openChart.getAttribute('aria-disabled') === 'true' || !openChart.getAttribute('href')) {
      event.preventDefault()
    }
  })

  for (const button of copyButtons) {
    button.addEventListener('click', async () => {
      const text = codeElements[button.dataset.copyKey]?.textContent || ''
      if (!text) return
      try {
        await writeClipboard(text)
        flashCopyButton(button, 'action.copied')
        liveStatus.textContent = t('action.copied')
      } catch {
        flashCopyButton(button, 'action.copyFailed')
        liveStatus.textContent = t('action.copyFailed')
      }
    })
  }

  if (typeof window.addEventListener === 'function') {
    window.addEventListener('resize', refreshSwitchThumbs)
    window.addEventListener('load', refreshSwitchThumbs)
  }

  setupSwitchGroups()
  syncMode(false)
  syncCustomDates()
  applyPageTheme(pageThemeMode)
  applyLanguage(pageLang)
  refreshSwitchThumbs()
})()
