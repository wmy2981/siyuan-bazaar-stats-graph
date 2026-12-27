# SiYuan Bazaar Stats Graph

[English](./README.md) | 简体中文

为 [SiYuan Note](https://github.com/siyuan-note/siyuan) 集市包生成静态 SVG 趋势图与开发者个人主页卡片，由 Cloudflare Workers 驱动，数据来自 [TCOTC/siyuan-bazaar-stats](https://github.com/TCOTC/siyuan-bazaar-stats) 的公开历史记录。

_示例图（使用实时数据）：_

![wmy2981/ai-title-siyuan 的实时图表](https://siyuan-bazaar-stats-graph.sr1.cc.cd/api/chart/wmy2981/ai-title-siyuan?metrics=downloads&range=90d&area=true&lang=zh)

_开发者个人主页卡片示例：_

![wmy2981 的思源集市开发者卡片](https://siyuan-bazaar-stats-graph.sr1.cc.cd/api/developer/wmy2981?limit=5&lang=zh)

## 图表生成器

打开[交互式图表生成器](https://siyuan-bazaar-stats-graph.sr1.cc.cd/)：可切换生成单包趋势图或开发者个人主页卡片，调整全部参数、实时预览 SVG，并复制链接、HTML 图片标签或 README Markdown。默认 `lang=auto`，嵌入后跟随每位读者的浏览器语言。

## 嵌入到 README

```md
![包趋势](https://siyuan-bazaar-stats-graph.sr1.cc.cd/api/chart/OWNER/REPO?metrics=downloads,rating,ratings&range=90d&lang=zh)
![开发者主页卡片](https://siyuan-bazaar-stats-graph.sr1.cc.cd/api/developer/OWNER?lang=zh)
```

把 `OWNER/REPO` 换成包的 GitHub 仓库，或把 `OWNER` 换成开发者的 GitHub 用户名；服务通过上游统计摘要解析包信息（单包图表找不到时回退到思源集市官方索引），无需 API Key。生产环境地址：`https://siyuan-bazaar-stats-graph.sr1.cc.cd`。

## 接口

```text
GET /api/chart/{owner}/{repo}
GET /api/png/chart/{owner}/{repo}
GET /api/developer/{owner}
GET /api/png/developer/{owner}
GET /api/data/chart/{owner}/{repo}
GET /api/data/developer/{owner}
```

`/api/chart/{owner}/{repo}` 始终返回一份自包含的 `image/svg+xml` 文档，输入错误与上游错误也是如此，这样错误会直接显示出来，而不是在 GitHub README 里变成一张破图。成功图表缓存 30 分钟，错误图表缓存 1 分钟。上游故障期间，最近一次成功的图表最多可继续提供 24 小时，并带 `X-Chart-Status: stale` 与 `X-Cache: STALE`；其他情况 `X-Chart-Status` 为 `ok` 或 `error`。

`/api/png/chart/{owner}/{repo}` 返回同样图表的 PNG，供无法渲染 SVG 或 CSS 变量的流程使用。PNG 在生成时就固定下来，因此 `theme` 必须写明固定外观：`light`、`dark` 或 `transparent`，不指定时按 `light` 处理；`theme=auto` 会被拒绝，因为图片生成后已经没有可以跟随的读者。浅色与深色卡片直接画进像素，图片查看器无法再改写背景，而 `theme=transparent` 保持透明通道。`lang=auto` 按英语处理，显式传入 `lang=zh` 仍然生效。首次请求时每个边缘节点会从 Google Fonts 获取 Noto Sans / Noto Sans SC（SIL OFL 1.1）的字形子集；获取失败时仍会出图，只是没有文字。错误图保留浅色背景以便阅读。参数、缓存与状态响应头与 SVG 接口一致。

### 参数

| 参数           | 取值                                                                                      | 默认值                     |
| -------------- | ----------------------------------------------------------------------------------------- | -------------------------- |
| `metrics`      | 逗号分隔的 `downloads`、`rating`、`ratings`                                               | `downloads`                |
| `range`        | `30d`、`90d`、`1y`、`all`                                                                 | `all`                      |
| `start`、`end` | UTC 日期，格式 `YYYY-MM-DD`；至少传一个即可，与 `range` 二选一                            | —                          |
| `theme`        | `light`、`dark`、`auto`、`transparent`；PNG 图表支持前两个与 `transparent`，不支持 `auto` | `auto`，PNG 接口为 `light` |
| `width`        | 320 到 1600 之间的整数                                                                    | `800`                      |
| `height`       | 200 到 1000 之间的整数                                                                    | `400`                      |
| `title`        | `true`、`false`                                                                           | `true`                     |
| `legend`       | `true`、`false`                                                                           | `true`                     |
| `grid`         | `true`、`false`                                                                           | `true`                     |
| `area`         | `true`、`false`；填充下载量曲线下方区域                                                   | `false`                    |
| `updated`      | `true`、`false`；显示上游数据最后更新时间                                                 | `true`                     |
| `lang`         | `en`、`zh`、`auto`                                                                        | `auto`                     |

只传 `start` 时加载该日期到最新观测，只传 `end` 时加载从最早观测到该日期（含当天），两个都传时加载该区间。

`theme=auto` 与 `lang=auto` 让同一份 SVG 自带两套配色和中英文标签，分别按读者的系统深浅色偏好与界面语言选择。图片拿不到 GitHub 页面主题，系统深色配浅色 GitHub 时仍会显示深色卡片；需要固定外观时显式指定 `theme` 或 `lang`。

`theme=transparent` 去掉背景卡片以及所有用背景色绘制的装饰，图表直接落在页面底色上；SVG 仍自带两套配色，因此文字、网格和坐标轴在浅色和深色页面上都清晰可读。

配色是内联 `<style>` 中的 CSS 自定义属性，因此 SVG 依赖 CSS 变量支持。忽略 `var()` 的渲染器（例如 cairosvg）会丢掉全部文字——标题、坐标轴标签与图例——只留下曲线和网格，`lang` 与 `theme` 都无法规避。用于 PDF 或图片导出时请改用支持 CSS 变量的渲染器，或使用上面的 PNG 接口。

`rating` 是 1 到 5 的加权平均分，`ratings` 是评分人数。下载量使用左轴，评分指标使用右轴；同时选择两个评分指标时，右轴标签成对显示平均分 / 人数。折线使用真实观测时间戳，评分空缺不连线；所选范围起点晚于首次观测时，把最后一次已知值延伸到起点边界，这对累计指标是正确表示。

### 开发者卡片参数

`/api/developer/{owner}` 与 `/api/png/developer/{owner}` 会汇总上游 `summary.json` 中属于该 GitHub `owner`（忽略大小写）的所有在架集市包，内嵌其 GitHub 头像（以 `data:` URI 自包含嵌入，获取失败时回退为内置图标），并展示总下载量、24 小时增量、包数量与分类分布、加权平均评分以及热门作品排行。

| 参数      | 取值                                                                                      | 默认值                     |
| --------- | ----------------------------------------------------------------------------------------- | -------------------------- |
| `layout`  | `full`（含热门作品榜）、`compact`（紧凑总览）                                             | `full`                     |
| `type`    | 逗号分隔的 `plugins`、`themes`、`widgets`、`icons`、`templates`                           | 全部分类                   |
| `limit`   | 1 到 10 之间的整数（`full` 布局下展示的热门作品数量）                                     | `5`                        |
| `hide`    | 逗号分隔的 `avatar`、`rating`、`delta`、`types`、`packages`                               | —                          |
| `name`    | 自定义展示名称（1 到 60 个可打印字符）                                                    | GitHub `owner`             |
| `icons`   | `true`、`false`；在热门作品列表显示集市包图标（缺失、超时或失败时回退为分类圆点）         | `false`                    |
| `theme`   | `light`、`dark`、`auto`、`transparent`；PNG 接口支持前两个与 `transparent`，不支持 `auto` | `auto`，PNG 接口为 `light` |
| `width`   | 320 到 1600 之间的整数                                                                    | `540`                      |
| `height`  | 140 到 1000 之间的整数；省略时按内容自动计算高度                                          | 自动                       |
| `title`   | `true`、`false`                                                                           | `true`                     |
| `updated` | `true`、`false`；显示上游数据最后更新时间                                                 | `true`                     |
| `lang`    | `en`、`zh`、`auto`                                                                        | `auto`                     |

### 结构化 JSON 数据接口

`/api/data/chart/{owner}/{repo}` 与 `/api/data/developer/{owner}` 为第三方开发者提供与图表和开发者卡片同源的完整结构化 JSON 数据，适用于自建仪表盘、组件、机器人或自定义可视化。

与图片接口不同，JSON 数据接口遵循标准 REST HTTP 状态码语义（`200`、`400`、`404`、`405`、`502`、`503`），出错时返回包含机器可读错误码与中英文双语文案的结构化错误体（`{ schema, error: { code, status, message, hint, localized: { en, zh }, params? } }`），支持 `HEAD` 与 `OPTIONS` CORS 预检，并复用相同的 30 分钟边缘缓存与上游故障 24 小时陈旧兜底策略（`X-Chart-Status: stale`、`X-Cache: STALE`）。

**`GET /api/data/chart/{owner}/{repo}`** 返回单包完整元数据（含来自思源官方集市目录的双语 `displayNames` 与 `descriptions`）、当前快照指标（下载量、24h 增量、含五星分布的评分信息）、所选时间窗口的区间统计分析（`start`、`end`、`delta`、`deltaPercent`、`min`、`max`、`averagePerDay`、`spanDays`）、`sparklines`、`links`，以及完整时间序列 `series`（Unix 毫秒时间戳、ISO-8601 UTC 时间字符串、起始边界延续标记 `synthetic`、各指标数值与五星评分分布 `ratingDistribution`）。

| 参数           | 取值                                                           | 默认值                     |
| -------------- | -------------------------------------------------------------- | -------------------------- |
| `metrics`      | 逗号分隔的 `downloads`、`rating`、`ratings`                    | `downloads,rating,ratings` |
| `range`        | `30d`、`90d`、`1y`、`all`                                      | `all`                      |
| `start`、`end` | UTC 日期，格式 `YYYY-MM-DD`；至少传一个即可，与 `range` 二选一 | —                          |
| `lang`         | `en`、`zh`、`auto`（控制错误响应顶层文案语言）                 | `auto`                     |

**`GET /api/data/developer/{owner}`** 返回开发者 GitHub 身份信息、全部集市作者别名、汇总统计 `summary`（总下载量、24h 增量、加权平均评分及聚合五星分布、`topPackage` 等）、分类型统计 `categories`（`counts`、`allCounts` 及带占比与评分的 `breakdown`），以及全部作品明细列表 `packages`（含双语 `displayNames`/`descriptions`、`sparklines`、五星分布、下载占比与各包的关联接口链接）。

| 参数    | 取值                                                                 | 默认值      |
| ------- | -------------------------------------------------------------------- | ----------- |
| `type`  | 逗号分隔的 `plugins`、`themes`、`widgets`、`icons`、`templates`      | 全部分类    |
| `sort`  | `downloads`、`rating`、`ratings`、`delta24h`、`updated`、`name`      | `downloads` |
| `limit` | 1 到 100 之间的整数（仅截断 `packages`；`summary` 仍覆盖全部匹配包） | 返回全部    |
| `lang`  | `en`、`zh`、`auto`（控制错误响应顶层文案语言）                       | `auto`      |

### 示例

```text
/api/chart/OWNER/REPO?metrics=downloads&range=30d&area=true&lang=zh
/api/chart/OWNER/REPO?metrics=downloads,rating&theme=dark&width=960&height=480&lang=zh
/api/chart/OWNER/REPO?metrics=rating,ratings&start=2026-08-01&end=2026-10-01&lang=zh
/api/png/chart/OWNER/REPO?metrics=downloads&range=90d&theme=dark
/api/developer/OWNER?layout=full&limit=5&lang=zh
/api/developer/OWNER?layout=compact&theme=dark&type=plugins&lang=zh
/api/png/developer/OWNER?theme=light&lang=zh
/api/data/chart/OWNER/REPO?range=90d
/api/data/developer/OWNER?sort=downloads
```

SVG 刻意保持静态：没有脚本、外部资源、Cookie 或运行时的浏览器依赖，GitHub 的图片代理可以安全地缓存并渲染它。

## 接口描述

[`GET /openapi.yaml`](https://siyuan-bazaar-stats-graph.sr1.cc.cd/openapi.yaml) 提供所有图表、开发者卡片及结构化 JSON 数据接口的 OpenAPI 3.1 描述：参数与默认值、JSON 响应结构、状态与缓存响应头、错误语义以及示例。可据此生成客户端或供工具消费；README 只概述其中已文档化的内容。

[接口文档](https://siyuan-bazaar-stats-graph.sr1.cc.cd/docs) 用 Swagger UI 渲染同一份描述，可填参数并在浏览器里直接调用接口。文档页面及其 Swagger UI 资源都由本 Worker 提供，不从任何第三方加载。

## 数据

- 包仓库映射来自上游统计摘要，找不到时回退到思源集市官方索引。
- 历史数值来自上游包详情 JSON，每月原始快照作为兜底。观测只在数值变化时记录，最快每 30 分钟一次，起始于 2026 年 8 月，GitHub 定时调度可能延迟数小时。图表在右下角以小字显示上游数据的最后更新时间（即最新观测时间，UTC、精确到秒），图表太窄放不下时改到图例下方；可用 `updated=false` 隐藏。标题不再带日期。
- 时间戳取自集市的 `publishedAt`，不是采集时刻，因此各点间隔不均匀，数值无变化的时段也没有对应的点。
- 已下架的包会从上游产物中消失，这类图表返回 `packageNotFound`。
- 上游产物带 `schema`，取值不同会直接报错，而不是按字段含义未变来读取；字段、地址与快照语义由上游[数据契约](https://github.com/TCOTC/siyuan-bazaar-stats/blob/main/docs/data-contract.md)冻结。
- 图表缓存 30 分钟，因此新观测会在上游发布后最多 30 分钟出现在图中。

本项目不复制、也不再分发独立的历史数据库，图上除 [NOTICE.md](./NOTICE.md) 所列字段外不显示其他内容，上游的修正会体现在后续刷新的图表中。

## 开发

需要 Node.js 22.23+ 或 24.22+、pnpm，以及 [Cloudflare `cf` CLI](https://developers.cloudflare.com/cf/)。

```sh
pnpm install
pnpm run dev          # cf dev
pnpm test             # 单元测试与数据契约测试
pnpm run typecheck
pnpm run build        # cf build
pnpm run check        # 全部本地检查
pnpm run demo:check   # 校验、构建并检查思源插件示例包
pnpm run deploy       # cf deploy，需先 cf auth login
```

## 许可与署名

源代码采用 [MIT](./LICENSE)。

图表展示的统计数据来自 [TCOTC/siyuan-bazaar-stats](https://github.com/TCOTC/siyuan-bazaar-stats)，以 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 授权发布。署名、使用的字段、所做处理与图表图片的再使用见 [NOTICE.md](./NOTICE.md)；`b3logfile.com` 各域名下由平台提供的文件与图标权利归其提供方，不在这两个许可的覆盖范围内。本项目与思源笔记官方及思源集市无隶属关系，未获其背书。
