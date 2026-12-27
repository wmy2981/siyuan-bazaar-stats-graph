# 集市统计图表演示

[English](./README.md) | [许可证](./LICENSE)

一个思源笔记插件示例，演示如何调用结构化 JSON 数据 API（`GET /api/data/chart/{owner}/{repo}` 与 `GET /api/data/developer/{owner}`），并在客户端完全采用思源原生 UI 风格自行绘制集市包趋势图表与开发者资料卡片。

## 核心特性

- **完全思源原生风格**：基于原生 TypeScript、DOM、SVG 与 SCSS 实现，全面使用思源 `--b3-*` 主题变量、原生 `Dialog` / `Setting` 组件、`b3-*` 控件样式与思源内置 SVG 图标，自动适配亮色、暗色及第三方主题。
- **可交互包趋势图表**：
  - 支持 `downloads`（下载量）、`rating`（平均评分）、`ratings`（评分人数）多指标自由组合与双 Y 轴自动分配。
  - 严格保留缺失评分区间断线语义（不跨空白强行连线），并标注窗口边界基线点（`synthetic`）。
  - 支持鼠标悬停十字准星与数值浮窗、KPI 摘要卡片、24 小时增量徽章、五星评分分布条及数据源标注。
  - 支持预设时间范围（`30d`、`90d`、`1y`、`all`）及自定义 UTC 起止日期（`start` / `end`）。
- **开发者资料卡片**：
  - 支持 `full`（完整）与 `compact`（紧凑）两种布局、多类型筛选（`plugins`、`themes`、`widgets`、`icons`、`templates`）、全部 6 种排序（下载量、平均评分、评分人数、24h 增量、最近更新、名称）及返回条数限制（`0` 表示全部，`1–100` 限流）。
  - 绘制分类占比堆叠条、汇总五星评分分布、作品下载量迷你 SVG Sparkline 走势图与作品图标（加载失败自动降级为内置分类图标）。
  - 支持自定义显示名称与 8 项精细板块隐藏控制（头像、评分、24h 增量、分类统计、包列表、迷你走势、头部标题、底部更新时间）。
  - 支持双向跳转：点击开发者作品列表中的任意条目即可直接查看该包趋势图，点击包头部作者可跳转开发者卡片。
- **完整设置与实时参数面板**：
  - 原生 `Setting` 设置弹窗覆盖 API 服务地址、请求超时、内存缓存时长、语言偏好、调试日志开关及图表/开发者全部默认参数，支持清空缓存与一键恢复默认。
  - 主弹窗内提供可折叠实时参数栏：纯视觉选项直接基于内存数据零延迟重绘，且支持一键将当前参数保存为默认设置。
- **遵循思源网络与存储规范**：所有外部请求统一经内核 `/api/network/forwardProxy` 发出，完整解析结构化双语错误与操作提示（`hint`）；持久化写入带落盘校验，卸载不删用户配置。

## 使用入口

- **顶栏图标**：左键打开集市统计弹窗；右键菜单可直达「包趋势图表」「开发者资料卡片」「插件设置」。
- **命令面板**：提供打开集市统计面板、打开包趋势图表、打开开发者资料卡片、打开设置 4 条命令。
- **插件设置**：可在思源「设置 → 集市 → 已下载插件」或主弹窗右上角设置按钮打开。

## 本地开发与打包

需要 Node.js >= 24 与 pnpm（已纳入根仓库 pnpm workspace，通过 `catalog:` 与主项目共享 `vite`、`typescript`、`@types/node`）：

```bash
# 在仓库根目录执行一次安装
pnpm install

# 在 examples/siyuan-plugin-demo/ 目录执行（或在根目录用 pnpm --filter siyuan-bazaar-stats-demo）
pnpm run render:icon
pnpm run render:preview
pnpm run typecheck
pnpm run build
pnpm run verify:package
```

执行 `pnpm run build` 后将生成 `dist/` 及扁平结构的 `package.zip`。

## 限制与数据归属

- 插件需联网访问已配置的结构化数据 API（默认：`https://siyuan-bazaar-stats-graph.sr1.cc.cd`）。
- 底层集市统计数据来自 [TCOTC/siyuan-bazaar-stats](https://github.com/TCOTC/siyuan-bazaar-stats)（CC BY 4.0）。
- 在发布服务模式下默认禁用（`disabledInPublish: true`）。
- 卸载插件时保留 `data/storage/petal/siyuan-bazaar-stats-demo/` 中的用户设置，便于重装后恢复。

## 开源许可

[MIT](./LICENSE)
