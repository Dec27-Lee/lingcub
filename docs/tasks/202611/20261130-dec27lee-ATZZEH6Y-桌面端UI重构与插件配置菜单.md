# 20261130-dec27lee-ATZZEH6Y 桌面端UI重构与插件配置菜单

- **任务 ID**：20261130-dec27lee-ATZZEH6Y
- **任务名**：桌面端UI重构与插件配置菜单
- **创建人**：Dec27-Lee
- **创建时间**：2026-11-30 15:38:00
- **最后更新人**：Dec27-Lee
- **更新时间**：2026-11-30 15:38:00
- **相关材料**：
  - [任务索引](../INDEX.md)
  - [参考项目配置页](../../../../feishu-bridge-claude/setup/config-ui/page.html)（本机 `E:\Develop_E\feishu-bridge-claude`，82KB 单文件，含亮/暗两套 token）
  - [现有桌面壳](../../../src/desktop/app-page.html)（782 行，CSS/JS 内联单文件）

## 1. 需求描述

负责人原话：「目前可视化界面的 UI，无论是配色还是布局都太丑了，每个插件如果支持配置也应该按照插件展示菜单然后点击支持配置。
你深度研究一下参考项目的 UI 布局，然后重构一下 UI，定义好组件库样式库字体样式颜色样式等等等等来复用，
支持明亮模式和深色模式切换，而不是直接写死页面。」

拆成可验收的六条：

1. **样式不再是内联死值**：颜色/字体/间距/圆角/阴影/动效全部收进 token 文件，页面与组件只引用变量。
2. **组件库**：按钮、输入、下拉、开关、卡片、表格、胶囊、空态、提示、抽屉、模态、分段控件各有一套类名与状态（默认/悬停/聚焦/禁用）。
3. **亮/暗两套主题**，可在面板内切换（跟随系统 / 亮 / 暗），选择持久化，刷新不丢。
4. **插件配置按插件出菜单**：侧栏「插件」分组下，每个有配置的插件一项，点进去只显示该插件的配置；内核级配置单独一项「通用配置」。
5. 布局向参考项目靠：左栏（品牌 + 分组导航 + 底部状态）／主区（页头 + 内容 + 固定操作条）。
6. 既有功能一个不丢：概览、消息、会话、插件台账、追踪、命令面板、详情抽屉、自动回复策略编辑器、配置保存/保存并重启。

非目标（本批不做）：移动端适配打磨、图表化、国际化、插件自带 UI 页（`ui.json` nav/slot）的样式统一改造。

## 2. 技术设计

### 2.1 文件边界（并行改动的契约）

| 文件 | 角色 | 谁写 |
| --- | --- | --- |
| `src/desktop/ui/tokens.css` | 设计 token：颜色/字体/字号/间距/圆角/阴影/动效，亮暗两套 | 子代理 A |
| `src/desktop/ui/components.css` | 组件库：按钮/表单/开关/卡片/表格/胶囊/空态/提示/抽屉/模态/分段 | 子代理 A |
| `src/desktop/ui/layout.css` | 骨架：app/rail/nav/topbar/main/section/工具条 | 子代理 A |
| `src/desktop/ui/theme.js` | 主题切换与持久化（`localStorage` key `lingcub.theme`） | 主控 |
| `src/desktop/app-page.html` | 只剩 DOM 骨架 + 业务 JS，`<link>` 引上面三份 CSS | 主控 |
| `src/desktop/plugin-config.ts` | 纯函数：把配置字段按插件归属分组 | 子代理 B |
| `src/kernel/config-schema.ts` | `ConfigField` 增 `owner`（插件 id 或 `core`） | 子代理 B |
| `src/desktop/server.ts` | `/ui/<file>` 静态路由 + 注入带 `owner` 的字段 | 主控 |
| `docs/tasks/_scratch/ui-reference-audit.md` | 参考项目 UI 对照（布局/组件/交互/亮暗） | 子代理 C |

### 2.2 主题机制

- `<html data-theme="light|dark|auto">`；`auto` 由 JS 解析成实际值写到 `data-theme`（同时保留 `data-theme-pref="auto"` 记住选择）。
- token 只写两套：`:root`（亮）与 `[data-theme="dark"]`（暗）。组件 CSS 只引用变量，**不写死颜色**。
- 切换按钮在顶栏右侧，三态（跟随系统/亮/暗），选择写 `localStorage`；`auto` 时监听 `prefers-color-scheme` 变化。
- 首屏防闪：`theme.js` 用 `defer` 且在 `<head>` 里同步执行一次（内联 3 行引导），先定 `data-theme` 再渲染。

### 2.3 插件配置归属（纯函数）

输入：`describeConfig(生效配置)` 的字段 + 各配置段解析出的插件 id（`sources.<名>.plugin`、`channels.<名>.plugin`、
`classifiers.<名>.plugin`、`scenarios.<id>.plugin`）。输出：

```ts
interface ConfigOwnerView { owner: string; label: string; segment: string; fields: ConfigField[] }
```

- 字段路径首段是 `sources|channels|classifiers|scenarios` → 归属该段的 `plugin`；`executor_policies.*` 跳过（平台事实不上页面）；其余 → `core`。
- `label`：插件 id 去掉前缀（`scenario-analysis` → `analysis`），再用可选的中文名表 `PLUGIN_LABELS` 覆盖；`core` → 「通用配置」。
- 顺序：`core` 第一，其余按 label 排。
- 纯函数、不读文件；单测覆盖「未知段/缺 plugin/executor_policies 跳过/排序」。

### 2.4 类名契约（样式与页面同时依赖，先定后写）

- 骨架：`.app .rail .rail-brand .rail-nav .nav-group .nav-label .nav-item(.active) .rail-foot .main .topbar .topbar-titles .topbar-actions .view .section .section-head .section-title .section-hint`
- 容器：`.card .card-title .card-body .card-foot .panel .stack .row .grid-2 .grid-3 .grid-4 .toolbar .empty .spacer`
- 表单：`.form .field .field-label .field-hint .field-note .input .textarea .select .checkbox .switch .switch-input .segmented .segmented-item`
- 按钮：`.btn .btn-primary .btn-ghost .btn-danger .btn-sm .btn-icon`
- 数据：`.table-wrap .table .mono .truncate .pill .pill-ok .pill-warn .pill-danger .badge .badge-live .kv .kpi .kpi-label .kpi-value .kpi-foot`
- 浮层：`.drawer-backdrop .drawer .drawer-head .drawer-title .drawer-sub .drawer-close .drawer-body .drawer-section .modal-backdrop .modal`
- 反馈：`.alert .alert-ok .alert-warn .alert-danger .text-muted .text-danger .code`
- 自动回复策略卡：`.policy-list .policy-card .policy-head .policy-no .policy-title .policy-ops .policy-conds .cond .policy-add`
- 主题切换：`.theme-switch`

### 2.5 视觉口径（主控拍板，A 照做）

- 字体：`--font-sans` = 系统栈（含 `Microsoft YaHei`/`PingFang SC`）；`--font-mono` = `ui-monospace`/`Cascadia Mono`/`Consolas`；数字 `tabular-nums`。
- 字号刻度：11/12/13/14/16/18/22/28；正文 13px，行高 1.55。
- 间距：4/8/12/16/24/32/48（`--space-1..7`）。
- 圆角：6/10/14（`--radius-sm/md/lg`）；阴影两档（`--shadow-1` 卡片、`--shadow-2` 浮层）。
- 中性色阶（亮）：`#ffffff / #f7f8fa / #eef0f4 / #e3e6ec / #d5d9e1`；文字 `#1a1d24 / #5b6373 / #8a92a3`。
- 中性色阶（暗）：`#0f1116 / #14171e / #1a1e27 / #232834 / #2d3341`；文字 `#e8ebf2 / #a2aabc / #6f7788`。
- 强调色：亮 `#2f6bff`（悬停 `#1f57e6`），暗 `#7aa2ff`（悬停 `#94b4ff`）；`--accent-soft` 为 12% 透明。
- 语义：成功 `#1f9d5a`/`#4fd18b`，警告 `#b7791f`/`#e0b45c`，危险 `#c93c3c`/`#ef7a7a`。
- 动效：`--dur-fast: 120ms`、`--dur: 180ms`、`--ease: cubic-bezier(.2,.7,.3,1)`；只动颜色/阴影/位移，不做大幅动画。

## 3. 实施计划

### 第 1 轮（2026-11-30，并行）

| 并行线 | 内容 | 产出 |
| --- | --- | --- |
| A（子代理） | 按 §2.4 类名与 §2.5 口径写 `tokens.css` / `components.css` / `layout.css` | 三个新 CSS 文件 |
| B（子代理） | `plugin-config.ts` 纯函数 + `ConfigField.owner` + 单测 + 套件登记 | 新模块与测试 |
| C（子代理） | 读参考项目 `page.html`，产出布局/组件/交互/亮暗对照 | `_scratch/ui-reference-audit.md` |
| 主控 | `theme.js`、`server.ts` 静态路由与 owner 注入、`app-page.html` 骨架与配置视图改造 | 页面可用 |

验证口径：`pnpm build && pnpm test` 全绿；页面结构断言（含 theme.js 引用、nav 动态插件项、配置视图按 owner 过滤）；
真机冒烟：起 `lingcub ui` + headless Edge 截图亮/暗两套与「插件配置」页；变异反证（去掉 owner 过滤 → 配置页断言红）。

### 第 1 轮结果（2026-11-30）

落地：

| 文件 | 内容 |
| --- | --- |
| `src/desktop/ui/tokens.css`（3.4KB，76 个变量） | 颜色/字体/字号/间距/圆角/阴影/动效，亮暗两套；`[data-theme=dark]` 覆盖 |
| `src/desktop/ui/components.css`（33KB） | 按钮/表单/开关/分段/卡片/表格/胶囊/空态/提示/抽屉/模态/策略卡/命令面板；组件内**零颜色字面量**（实测 grep `#hex` = 0） |
| `src/desktop/ui/layout.css` | 骨架：rail/main/topbar/view/section、插槽 iframe、抽屉正文、配置页粘底操作条、窄屏塌陷；`[hidden]{display:none!important}` |
| `src/desktop/ui/theme.js` | 三档主题（跟随系统/亮/暗）+ localStorage 持久化 + `?theme=` 强制（截图用，不落盘） |
| `src/desktop/plugin-config.ts` | `configOwnerViews`：字段按插件归属分组，core 第一，其余按中文名排；`PLUGIN_LABELS` 补齐 20+ 插件中文名 |
| `src/kernel/config-schema.ts` | `ConfigField.owner`（由 plugin-config 盖章，describeConfig 不算） |
| `src/desktop/app-page.html` | 去掉内联 `<style>`（50KB→37KB），引三层样式；侧栏增「插件配置」分组；配置视图按 owner 过滤；主题三档按钮；`#/settings/<插件>` 深链 |
| `src/desktop/server.ts` | `/ui/<白名单>` 静态路由（带令牌）；注入 `__OWNERS__`、`__UI_TOKEN__`、盖章后的 `__FIELDS__` |
| `scripts/copy-assets.mjs` | `src/desktop/ui/*` 一起进 dist（否则 dist 里样式 404） |

真机冒烟抓出的五个真 bug（都已修，且都是截图/取数才发现的）：

1. `[hidden]` 被组件自己的 `display:flex` 盖掉 → 抽屉与命令面板一直挂在页面上。
2. 占位符用 `String.replace` 只替第一处 → `__UI_TOKEN__` 出现 4 次，后三个样式/脚本 403，整页裸奔。
3. 注入的是**未盖章**的字段（`configOwnerViews` 盖章在副本上）→ 150 个字段全 `owner=undefined`，插件页空。
4. `scenarios.<id>` 段没写 `plugin` 时用 `??` 兜底，空串不会被替换 → 场景字段全掉回「通用配置」。
5. `body || 空态 + 操作条` 少了括号 → 有内容时保存按钮被吞掉。
6. 插槽 iframe 被 `.ui-slot iframe{height:calc(100vh-190px)}` 撑满 → 首屏近千像素空白。

验证：

| 检查 | 结果 |
| --- | --- |
| `pnpm build` | 绿 |
| `pnpm test` 全量 | 769 条 / 767 通过；2 条红是 `presence-sampler`、`spawn`（真起 PowerShell/子进程，并行满载时超时），**单跑 5/5 通过**，与本次改动无关 |
| 页面结构断言 | 新增 3 条（三层样式引用 + 无内联 style/无写死颜色；主题三档与 `__OWNERS__`；配置页 owner 过滤） |
| 主题行为测试 | `theme.test.ts` 4 条：跟随系统、手动覆盖并持久化、记住上次选择、`?theme=` 强制不落盘 |
| 服务端 | `runtime.test.ts` 加一条：`/ui/*.css|js` 带令牌 200、无令牌 403、白名单外 404；首页注入字段带 owner |
| 归属纯函数 | `plugin-config.test.ts` 6 条 + 子代理 4 次变异反证（跳过 executor_policies / core 特判 / 丢字段 / 去前缀兜底，全部真红后还原） |
| 真机截图 | 亮色概览、暗色概览、通用配置（粘底保存条）、插件配置（`分析`，只有 6 个场景字段）四张，均按 1475×1200 截 |

已知未做：

- 大量配置字段仍显示英文（只去掉段前缀，如 `analysis.backfillBeforeMinutes`）；要中文名得逐项登记 `LABELS`。
- 「只看改动」「恢复本页默认」仍未做（需要基线 vs 覆盖层差量 API）。
- 插件自带 UI 页（`ui.json` nav/slot）没有套新样式，仍是 iframe 里各自的样子。

### 第 2 轮（2026-11-30，改为直接照 DSH 设计规范）

负责人反馈：风格仍奇怪、很多地方没用组件库、字体也不对，要求**直接按 DSH 的界面组织与设计规范**做。

取证：DSH 装在自己的 `app.asar` 里（214MB），Web 资源要按 asar 格式解析才能取到。已抽出 226 个 CSS（1.06MB）
到 `data/_dsh-ui/all/`，其中设计规范源头是 `@deepseek-ai/dsh-client-ui-theme/src/styles/`：

| 规范项 | 实测值 | 出处 |
| --- | --- | --- |
| 字体 | `-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', …`；等宽 `'SF Mono', 'JetBrains Mono', …`（故意不带裸 `monospace`） | `base.css:8-13` |
| 圆角 | 4 / 8 / 12 / 16 / 20 / 28px + 999 | `base.css:19-24` |
| 主色 | `brand-primary` 是**近黑/近白**；蓝色强调是 `state-business-primary`（亮 `rgb(65,118,230)`，暗 `rgb(122,170,255)`） | `design-platform.css:205-217,431` |
| 语义 token | 146 个 `--dsw-alias-*`，亮暗双值 | `design-platform.css` |
| 按钮 | 36 高 / `0 14px` / 圆角 12 / 14·22 字号行高 / `border-box`；次按钮描边 0.5px；图标钮 28×28 | `ModelsSection.module.css:137-153` 等 |
| 输入 | 40 高 / `0 14px` / 圆角 12 / 0.5px 描边 | 控件片 §2 |
| 设置行 | 上下 16px、`0.5px` 分隔线、标题 14/20、说明 12/18 secondary | `action-cards/SettingsRow.module.css:1-20` |
| 侧栏 | 收起 56px；导航项 32 高、圆角 12、悬停=选中同底色、无左侧指示条 | `SidebarRoot.module.css:40-45` |
| 对话框 | 824×800、圆角 28、遮罩无模糊 | 容器片 §5 |

改法：

- `tokens.css` 整份换成 DSH 色板 + 语义别名（亮 `:root` / 暗 `[data-theme='dark']`），变量名沿用 `--dsw-*`；
  另加设置卡片的 `--dsw-alias-settings-card-fill/stroke`。
- `components.css` 重写为 DSH 度量：按钮 36/r12/14px、输入 40/r12/0.5px、开关 36×20、分段、标签、KPI、卡片 r20、
  表格、设置行、抽屉、命令面板、策略卡；**零颜色字面量**。
- `layout.css` 重写为 DSH 骨架：`sidebar 248px`（浅灰 `sidebar-fill`）+ `page-head / page-body(唯一滚动) / page-foot`。
- `app-page.html` 去掉了所有旧类名（`.brand/.ico/.card-label/.health/.mini-*/.settings-group>.field/.err/.muted/.linkbtn` …），
  统一成组件类；页头/页脚/表格/KPI/设置行全部走组件；保存条改成铺满内容宽度的粘底条。
- `config-schema.ts` 给通用配置里的 `sessions.*`、`bus.*` 补了中文名（原来直接显示 `adoptIntervalSeconds`）。
- 插件插槽条（`main.header`）从首屏撤掉：它是独立 iframe，套不了本页 token，暗色下会留一条白条。

验证：`pnpm build` 绿；`pnpm test` **769/769 绿**；真机截图（亮色概览 / 通用配置 / 暗色概览）。
已知缺口：DSH 的 `primitives` 包（Button/Switch/Modal 本体）不随安装包分发，开关轨道几何是按消费方反推的近似值。

### 第 3 轮（2026-11-30，配置页找不到「自动回复」）

负责人反馈：自动发送消息的配置在界面上看不到。

实测：`/api/state` 里 `auto_reply.*` 四个字段都在（owner 空 = 通用配置），但通用配置盖章后仍有
65 个字段，分组顺序是 **会话(12) → 其它(38) → 清理(6) → 自动回复(4) → 总览(5)**，
「自动回复」前面压着 56 个字段——纯靠滚动必然漏（旧版无任何组间导航）。

改法：配置页改成 DSH 设置页同款「左目录 + 右内容」两栏；组数 >1 才出目录，点击 `<button data-toc=i>`
滚动到 `#grp-i` 并切高亮；单组（多数插件）保持单栏。

验证：`pnpm test` **771/771**（新增两条：多组出目录与锚点、单组不出目录）；
变异反证：把 `const toc=names.length>1` 改成恒假 → 「多组时出目录与锚点」立刻红，还原后绿。
