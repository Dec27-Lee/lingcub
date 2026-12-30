# DSH UI 设计 token 规范

> 用途：lingcub 配置页 / 插件页按 DSH 界面重做时照抄的取值表。
> 取材：DSH 安装包抽取件 `data/_dsh-ui/`（清单 `data/_dsh-ui/index.txt`）；行号均指该目录，路径省略前缀。
> 可信度：字体 / 颜色 / 圆角 / 阴影 / 焦点 / 滚动条 / 主题机制**逐字抄自源文件**（146 个语义 token 与 67 个静态色已用脚本逐值比对源文件，0 差异）；仅 §3.5 控件基础件高度标未确认。§5 引用的 `theme/src/client/theme-presenter.ts` 原抽取件缺失，已按 `index.txt` 记录的 asar 偏移补抽到同名路径。
> 抽取残留：`design-platform.css`、`focus.css`、`corner-shape.css` 首行有 1–2 字节残字（`}`、`E.`），不影响其后内容；`design-platform.css:3-5` 的 510 注释与它原本描述的声明已被拆开（原归属未确认）。

## 1. 字体

### 1.1 字体栈（`theme/src/styles/base.css`）

| 角色 | 变量 | 值 | 行 |
| --- | --- | --- | --- |
| 正文默认 | `--dsh-font-family-text-default` | `-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', Helvetica, Arial, sans-serif` | 8-9 |
| 正文出口 | `--dsw-font-family` | `var(--dsh-font-family-text-default)` | 10 |
| 品牌 | `--dsw-font-family-brand` | `'Montserrat', var(--dsh-font-family-text-default)` | 11 |
| 等宽默认 | `--dsh-font-family-code-default` | `'SF Mono', 'JetBrains Mono', 'Fira Code', Consolas, 'Liberation Mono', Menlo, Courier, 'PingFang SC', 'Microsoft YaHei'` | 12-13 |
| 等宽出口 | `--ds-font-family-code` | `var(--dsh-font-family-code-default)` | 14 |

- 等宽栈**故意不写裸 `monospace` 尾巴**：Windows 中文会回落 SimSun（:4-6 注释）。品牌字体只有 300/400/500 三档、`font-display: swap`（`brand-font.css:4-25`），无 600/700。用户自定义字体前置在 body 上，`''` 时重复默认栈（重复项惰性）：`--dsw-font-family: var(--dsh-font-family-text, <默认>), <默认>`、`--ds-font-family-code: var(--dsh-font-family-code, <默认>), <默认>`（:30-32）；变量名 `--dsh-font-family-<role>`，role ∈ text/code/terminal（`theme/src/theme-settings.ts:86-88`）。

### 1.2 固定字号刻度（`theme/src/styles/gradient-shadow-text.css`）

复合 `font` 简写（weight size/line-height family），另有 `-font-family/-font-weight/-font-size/-line-height/-font-style` 五个分解变量。

| token（weight 400 / 500） | 值 | 行 |
| --- | --- | --- |
| `--dsw-font-xl-24` | `600 24px/32px` | 187 |
| `--dsw-font-l-20` | `500 20px/28px` | 194 |
| `--dsw-font-m-18` | `500 16px/28px` | 201 |
| `--dsw-font-base-16` / `-base-strong-16` | `16px/24px` / `500 16px/24px` | 208 / 215 |
| `--dsw-font-s-14` / `-s-strong-14` | `14px/22px` / `500 14px/22px` | 222 / 229 |
| `--dsw-font-xs-13` / `-xs-strong-13` | `13px/20px` / `500 13px/20px` | 236 / 243 |
| `--dsw-font-xxs-12` / `-xxs-strong-12` | `12px/18px` / `500 12px/18px` | 250 / 257 |
| `--dsw-font-xxxs-11` / `-xxxs-strong-11` | `11px/14px` / `500 11px/14px` | 264 / 271 |

### 1.3 内容字号轴（用户可改）

| 角色 | 设置字段 | body 变量 | 范围 | 默认 | 行 |
| --- | --- | --- | --- | --- | --- |
| 正文 | `fontSize` | `--dsh-content-font-size` | 10–22 | 14px | theme-settings.ts:60 |
| 代码块 | `codeFontSize` | `--dsh-code-font-size` | 10–16 | 11px | theme-settings.ts:61 |
| 侧栏终端 | `terminalFontSize` | `--dsh-terminal-font-size` | 10–20 | 13px | theme-settings.ts:62 |

- **没有枚举档位**，步进器 ±1px（`theme/src/client/FontSizeRow.tsx:68-81`），整数校验 `isFontSize`（theme-settings.ts:135-138）。派生：`--dsh-content-font-delta = content − 14px`；次级 `--dsh-content-font-size-secondary = min(content − 1px, max(13px, content − 2px))`；`--dsh-code-font-delta = code − 11px`（gradient-shadow-text.css:59-65）。
- Markdown 阶梯按 0.875 等比缩放（正文 16 → 14）到整像素、再整体加 `--dsh-content-font-delta`：h1 `700 21px/30px`、h2 `700 19px/28px`、h3 `700 18px/26px`、h4 `600 14px/24px`、base `14px/24px`、base-strong `600`、table `13px/22px`、table-head `500 13px/22px`、small `12px/20px`、code `12px+delta / 19px+delta`、code-block `11px / 19px+delta`、code-block-small `11px / 16px+delta`（gradient-shadow-text.css:51-185）。

### 1.4 字重

- 只用 400 / 500 / 600 / 700。
- 510 原文：*"Figma font-weight 510 (an SF Pro variable-font weight) always renders as font-weight: 500 in this UI — non-variable webfonts snap intermediate weights unpredictably across platforms."*（design-platform.css:3-5）→ 设计稿 510 按 500 落地。
- **但代码仍有 5 处字面 `font-weight: 510`**：`all/dsh-client-ui-subagent/src/client/SubagentReadOnlyComposer.module.css:21`、`all/dsh-client-ui-workflow-run/src/client/WorkflowRunPanel.module.css:44,69`、`all/dsh-client-ui-settings-account/src/client/AccountSection.module.css:211`、`all/dsh-client-ui-directory-picker-browse/src/client/DirectoryBrowser.module.css:43,421`。与上述说明矛盾——**未确认**是遗留还是有意（取决这些位置是否用变量字体，抽取件查不到运行时字体解析）。

### 1.5 其它排版细节

- 数字 `font-variant-numeric: tabular-nums` **逐组件声明，无全局开关**（例 `theme/src/client/FontSizeRow.module.css:78`、`all/dsh-client-ui-chat/src/client/chat/ChatView.module.css:279`）。全局 body 只有 `font-family: var(--dsw-font-family, <同上默认栈>)`、`-webkit-font-smoothing: antialiased`、`-moz-osx-font-smoothing: grayscale`、`text-autospace: normal`（`all/dsh-web-frontend/dist/assets/index-B_7bmv2h.css` 内 `body{}`）；**body 不设 font-size / line-height**，尺寸一律走 §1.2 / §1.3。
- 动效：`--ds-ease-in-out: cubic-bezier(0.4, 0, 0.2, 1)`，`0.2s` / 快 `0.1s` / 慢 `0.3s`（base.css:15-18）。

## 2. 颜色

### 2.1 静态色板关键色（`design-platform.css:7-89`，亮暗各 82 个，仅 1 处不同）

| 色族 | 关键档位（逐字） | 行 |
| --- | --- | --- |
| neutral-bluish（主灰） | `00` `rgb(255, 255, 255)` · `50` `rgb(249, 250, 251)` · `55` `rgb(245, 247, 250)` · `60` `rgb(245, 246, 247)` · `75` `rgb(241, 243, 245)` · `100` `rgb(235, 238, 242)` · `150` `rgb(233, 236, 242)` · `200` `rgb(225, 229, 238)` · `300` `rgb(207, 211, 214)` · `400` `rgb(173, 178, 184)` · `500` `rgb(151, 157, 166)` · `600` `rgb(129, 133, 140)` · `700` `rgb(97, 102, 107)` · `750` `rgb(67, 69, 74)` · `800` `rgb(53, 54, 56)` · `850` `rgb(44, 44, 46)` · `875` `rgb(35, 35, 36)` · `900` `rgb(27, 27, 28)` · `950` `rgb(21, 21, 23)` · `1000` `rgb(15, 17, 21)` | 58-79 |
| deepseek（品牌蓝） | `50` `rgb(237, 243, 254)` · `100` `rgb(228, 237, 253)` · `200` `rgb(211, 226, 255)` · `300` `rgb(183, 200, 254)` · `400` `rgb(122, 170, 255)` · `450` `rgb(86, 134, 254)` · `500` `rgb(65, 118, 230)` · `600` `rgb(72, 104, 178)` · `800` `rgb(52, 65, 91)` · `900` `rgb(40, 49, 66)` | 24-35 |
| blue（辅助蓝） | `300` `rgb(147, 197, 253)` · `400` `rgb(96, 165, 250)` · `450` `rgb(77, 147, 248)` · `500` `rgb(59, 130, 246)` · `900` `rgb(14, 48, 116)` | 12-22 |
| amber（警告） | `100` `rgb(254, 245, 231)` · `400` `rgb(247, 173, 49)` · `500` `rgb(245, 158, 11)` · `600` `rgb(221, 134, 41)` · `900` `rgb(39, 36, 31)` | 7-11 |
| green（成功） | `100` `rgb(230, 250, 237)` · `400` `rgb(78, 209, 126)` · `500` `rgb(34, 197, 94)` · `900` `rgb(35, 60, 44)` · `500-a08` `rgb(34 197 94 / 8%)` · `500-a12` `rgb(34 197 94 / 12%)` | 36-41 |
| red（危险） | `50` `rgb(254, 242, 242)` · `100` `rgb(254, 226, 226)` · `400` `rgb(242, 90, 90)` · `500` `rgb(239, 68, 68)` · `600` `rgb(236, 19, 19)` · `900` `rgb(87, 12, 12)` · `400-a12` `rgb(242 90 90 / 12%)` · `600-a08` `rgb(236 19 19 / 8%)` | 80-87 |
| violet（完成态） | `400` `rgb(167, 139, 250)` · `600` `rgb(124, 58, 237)` | 88-89 |
| neutral（纯灰：卡片/代码块） | `00` `rgb(255, 255, 255)` · `50` `rgb(250, 250, 250)` · `100` `rgb(245, 245, 245)` · `200` `rgb(229, 229, 229)` · `300` `rgb(212, 212, 212)` · `550` `rgb(101, 103, 107)` · `600` `rgb(84, 85, 87)` · `700` `rgb(60, 60, 61)` · `800` `rgb(41, 41, 41)` · `850` `rgb(33, 33, 35)` · `1000` `rgb(0, 0, 0)` | 42-57 |

- `deepseek-400` 按设计师要求从平台原值 `rgb(103, 158, 254)` 提亮，用于深色 toast（:27-28 注释）。**亮暗唯一差异**：`--dsw-static-neutral-bluish-60` 亮 `rgb(245, 246, 247)`（:70）/ 暗 `rgb(249, 250, 251)`（:156）；其余 81 个静态色两套相同——深色不换色板，只换语义 token 指向。

### 2.2 语义 token 完整清单（146 个，亮暗各 146 个，键集合完全相同）

值列逐字照抄（多为 `var(--dsw-static-*)`，字面值查 §2.1）；**同一行的多个 token 取值完全相同**（按值分组以压缩行数，非省略）。亮色块 `design-platform.css:178-328`，暗色块 `:330-477`。

| token（同一行取值相同） | 亮（body） | 暗（body[data-ds-dark-theme]） |
| --- | --- | --- |
| `--dsw-alias-bg-base` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-950)` |
| `--dsw-alias-bg-document-preview` | `var(--dsw-static-neutral-bluish-100)` | `var(--dsw-static-neutral-bluish-950)` |
| `--dsw-alias-bg-document-selection` | `color-mix(in srgb, var(--dsw-static-blue-500) 40%, transparent)` | `color-mix(in srgb, var(--dsw-static-blue-500) 40%, transparent)` |
| `--dsw-alias-label-document-preview` · `--dsw-alias-label-secondary` | `var(--dsw-static-neutral-bluish-700)` | `var(--dsw-static-neutral-bluish-300)` |
| `--dsw-alias-bg-layer-1` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-875)` |
| `--dsw-alias-bg-layer-2` · `--dsw-alias-button-floating-fill` · `--dsw-specific-input-major` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-alias-bg-layer-3` · `--dsw-alias-label-primary-inverted` · `--dsw-alias-markdown-code-segment-selected` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-800)` |
| `--dsw-alias-bg-mask-1` | `rgba(0, 0, 0, 0.24)` | `rgba(0, 0, 0, 0.5)` |
| `--dsw-alias-bg-mask-2` | `rgba(0, 0, 0, 0.12)` | `rgba(0, 0, 0, 0.2)` |
| `--dsw-alias-bg-mask-3` | `rgba(0, 0, 0, 0.48)` | `rgba(0, 0, 0, 0.48)` |
| `--dsw-alias-bg-mask-photo` | `rgba(0, 0, 0, 0.88)` | `rgba(0, 0, 0, 0.88)` |
| `--dsw-alias-bg-mask-drop` | `rgba(255, 255, 255, 0.7)` | `rgba(39, 39, 48, 0.7)` |
| `--dsw-alias-bg-module-platform` · `--dsw-specific-selector` · `--dsw-specific-tip` | `var(--dsw-static-neutral-bluish-60)` | `var(--dsw-static-neutral-bluish-800)` |
| `--dsw-alias-bg-multi-select` | `var(--dsw-static-neutral-bluish-60)` | `var(--dsw-static-neutral-850)` |
| `--dsw-alias-bg-overlay` · `--dsw-alias-button-ghost-active-hover` | `var(--dsw-static-neutral-bluish-150)` | `var(--dsw-static-neutral-bluish-700)` |
| `--dsw-alias-bg-skeleton` | `rgba(0, 0, 0, 0.04)` | `rgba(255, 255, 255, 0.08)` |
| `--dsw-alias-border-inverted2` | `rgba(0, 0, 0, 0)` | `rgba(255, 255, 255, 0.08)` |
| `--dsw-alias-border-inverted` | `rgba(0, 0, 0, 0)` | `rgba(255, 255, 255, 0.06)` |
| `--dsw-alias-border-l1` | `rgba(0, 0, 0, 0.04)` | `rgba(255, 255, 255, 0.06)` |
| `--dsw-alias-border-l2-darkmode-thin` | `rgba(0, 0, 0, 0.1)` | `rgba(255, 255, 255, 0.06)` |
| `--dsw-alias-border-l2` | `rgba(0, 0, 0, 0.1)` | `rgba(255, 255, 255, 0.12)` |
| `--dsw-alias-border-l3` | `rgba(0, 0, 0, 0.12)` | `rgba(255, 255, 255, 0.16)` |
| `--dsw-alias-border-l4` | `rgba(0, 0, 0, 0.16)` | `rgba(255, 255, 255, 0.2)` |
| `--dsw-alias-border-selected` · `--dsw-alias-chart-system` · `--dsw-alias-hovercard-label-tertiary` | `var(--dsw-static-neutral-bluish-400)` | `var(--dsw-static-neutral-bluish-400)` |
| `--dsw-alias-brand-primary-invert` · `--dsw-alias-brand-primary` · `--dsw-alias-brand-text` · `--dsw-alias-label-primary` | `var(--dsw-static-neutral-bluish-1000)` | `var(--dsw-static-neutral-bluish-50)` |
| `--dsw-alias-brand-primary-new-colorprimary-new-color` | `rgb(65, 118, 230)` | `var(--dsw-static-deepseek-450)` |
| `--dsw-alias-button-contrast-fill` | `var(--dsw-static-neutral-bluish-700)` | `var(--dsw-static-neutral-bluish-50)` |
| `--dsw-alias-button-elevated-fill` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-750)` |
| `--dsw-alias-button-floating-hover` · `--dsw-alias-interactive-bg-hover-solid` | `var(--dsw-static-neutral-bluish-75)` | `var(--dsw-static-neutral-bluish-800)` |
| `--dsw-alias-button-ghost-active-border` | `var(--dsw-static-neutral-bluish-500)` | `var(--dsw-static-neutral-bluish-600)` |
| `--dsw-alias-button-ghost-active-fill` · `--dsw-alias-button-primary-dimmed` · `--dsw-specific-sidebar-nav-item-active` | `var(--dsw-static-neutral-bluish-100)` | `var(--dsw-static-neutral-bluish-750)` |
| `--dsw-alias-button-info-fill` · `--dsw-alias-link` · `--dsw-alias-state-business-primary` | `var(--dsw-static-deepseek-500)` | `var(--dsw-static-deepseek-400)` |
| `--dsw-alias-button-info-hover` | `var(--dsw-static-deepseek-400)` | `var(--dsw-static-deepseek-500)` |
| `--dsw-alias-button-primary-fill` | `var(--dsw-alias-brand-primary)` | `var(--dsw-alias-brand-primary)` |
| `--dsw-alias-button-primary-hover` | `var(--dsw-static-neutral-bluish-750)` | `var(--dsw-static-neutral-bluish-100)` |
| `--dsw-alias-button-tool-bar-fill-invisible` | `rgba(31, 31, 31, 0.36)` | `rgba(31, 31, 31, 0.36)` |
| `--dsw-alias-button-tool-bar-fill` | `rgba(84, 85, 87, 0.5)` | `rgba(84, 85, 87, 0.5)` |
| `--dsw-alias-button-tool-bar-hover` | `rgba(84, 85, 87, 0.6)` | `rgba(84, 85, 87, 0.6)` |
| `--dsw-alias-card-fill` | `var(--dsw-static-neutral-50)` | `var(--dsw-static-neutral-850)` |
| `--dsw-alias-card-fill-hover` | `var(--dsw-static-neutral-100)` | `var(--dsw-static-neutral-800)` |
| `--dsw-alias-card-tile-fill` | `color-mix(in srgb, var(--dsw-static-neutral-00) 50%, transparent)` | `color-mix(in srgb, var(--dsw-static-neutral-00) 5%, transparent)` |
| `--dsw-alias-chart-messages` | `var(--dsw-static-blue-450)` | `var(--dsw-static-blue-450)` |
| `--dsw-alias-chart-tools` · `--dsw-alias-hovercard-state-done` | `var(--dsw-static-violet-400)` | `var(--dsw-static-violet-400)` |
| `--dsw-alias-hovercard-bg` | `var(--dsw-static-neutral-bluish-850)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-alias-hovercard-label-primary` · `--dsw-alias-label-on-color` · `--dsw-alias-toast-label` · `--dsw-alias-tooltip-label` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-00)` |
| `--dsw-alias-hovercard-label-secondary` | `var(--dsw-static-neutral-bluish-300)` | `var(--dsw-static-neutral-bluish-300)` |
| `--dsw-alias-hovercard-state-error` · `--dsw-alias-state-error-secondary` | `var(--dsw-static-red-400)` | `var(--dsw-static-red-400)` |
| `--dsw-alias-illustration-background` | `var(--dsw-static-neutral-bluish-55)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-alias-illustration-backing` | `var(--dsw-static-neutral-bluish-310)` | `var(--dsw-static-neutral-bluish-750)` |
| `--dsw-alias-illustration-detail` | `var(--dsw-static-neutral-bluish-310)` | `var(--dsw-static-neutral-bluish-600)` |
| `--dsw-alias-illustration-inset` · `--dsw-alias-illustration-shadow` | `var(--dsw-alias-illustration-surface)` | `var(--dsw-alias-illustration-backing)` |
| `--dsw-alias-illustration-surface` | `var(--dsw-static-neutral-bluish-90)` | `var(--dsw-static-neutral-bluish-700)` |
| `--dsw-alias-interactive-bg-active` | `rgba(38, 49, 72, 0.1)` | `rgba(255, 255, 255, 0.14)` |
| `--dsw-alias-interactive-bg-hover-accent` | `rgba(38, 49, 72, 0.14)` | `rgba(255, 255, 255, 0.24)` |
| `--dsw-alias-interactive-bg-hover-danger` | `rgba(236, 19, 19, 0.05)` | `rgba(242, 90, 90, 0.15)` |
| `--dsw-alias-interactive-bg-hover` | `rgba(38, 49, 72, 0.06)` | `rgba(255, 255, 255, 0.08)` |
| `--dsw-alias-json-tree-hover` | `rgb(60 64 67 / 4%)` | `rgb(232 234 237 / 5%)` |
| `--dsw-alias-json-tree-icon` | `#5f6368` | `#9aa0a6` |
| `--dsw-alias-json-tree-keyword` · `--dsw-alias-json-tree-number` | `#1c00cf` | `#99c8ff` |
| `--dsw-alias-json-tree-property` | `#881391` | `#5db0d7` |
| `--dsw-alias-json-tree-punctuation` | `#202124` | `#e8eaed` |
| `--dsw-alias-json-tree-string` | `#c41a16` | `#f28b82` |
| `--dsw-alias-label-caption` | `var(--dsw-static-neutral-bluish-400)` | `var(--dsw-static-neutral-bluish-600)` |
| `--dsw-alias-label-deep-diving` | `color-mix(in srgb, var(--dsw-static-deepseek-500) 70%, var(--dsw-static-blue-950))` | `color-mix(in srgb, var(--dsw-static-deepseek-450) 55%, var(--dsw-static-neutral-bluish-400))` |
| `--dsw-alias-label-deep-diving-shimmer` | `color-mix(in srgb, var(--dsw-static-deepseek-500) 30%, var(--dsw-static-blue-950))` | `color-mix(in srgb, var(--dsw-static-blue-300) 65%, var(--dsw-static-deepseek-400))` |
| `--dsw-alias-label-dimmed` | `var(--dsw-static-neutral-bluish-200)` | `var(--dsw-static-neutral-bluish-750)` |
| `--dsw-alias-label-primary-bluish` | `var(--dsw-static-blue-900)` | `var(--dsw-static-neutral-bluish-50)` |
| `--dsw-alias-label-primary-dimmed` | `var(--dsw-static-neutral-bluish-950)` | `var(--dsw-static-neutral-bluish-100)` |
| `--dsw-alias-label-primary-foreground` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-1000)` |
| `--dsw-alias-label-shimmer` | `color-mix(in srgb, var(--dsw-static-neutral-1000) 30%, transparent)` | `color-mix(in srgb, var(--dsw-static-neutral-00) 45%, transparent)` |
| `--dsw-alias-label-tertiary` | `var(--dsw-static-neutral-bluish-600)` | `var(--dsw-static-neutral-bluish-400)` |
| `--dsw-alias-menu-icon` | `var(--dsw-static-neutral-bluish-800)` | `var(--dsw-alias-label-primary-dimmed)` |
| `--dsw-alias-markdown-citation` | `var(--dsw-static-neutral-bluish-100)` | `var(--dsw-static-neutral-bluish-800)` |
| `--dsw-alias-markdown-code-block-banner` | `var(--dsw-static-neutral-bluish-50)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-alias-markdown-code-block` · `--dsw-specific-login-input` · `--dsw-specific-sidebar-fill` | `var(--dsw-static-neutral-bluish-50)` | `var(--dsw-static-neutral-bluish-900)` |
| `--dsw-alias-markdown-code-segment-unselected` | `var(--dsw-static-neutral-bluish-75)` | `var(--dsw-static-neutral-bluish-900)` |
| `--dsw-alias-markdown-inline-code` | `var(--dsw-static-neutral-50)` | `var(--dsw-static-neutral-800)` |
| `--dsw-alias-markdown-placeholder` | `var(--dsw-static-neutral-bluish-60)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-alias-markdown-tag` | `var(--dsw-static-neutral-bluish-75)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-alias-scrollbar-bg-l1` · `--dsw-specific-guide-hero` | `var(--dsw-static-neutral-200)` | `var(--dsw-static-neutral-700)` |
| `--dsw-alias-scrollbar-bg-l2` | `var(--dsw-static-neutral-200)` | `var(--dsw-static-neutral-600)` |
| `--dsw-alias-scrollbar-hover-l1` · `--dsw-alias-state-idle-primary` | `var(--dsw-static-neutral-300)` | `var(--dsw-static-neutral-600)` |
| `--dsw-alias-scrollbar-hover-l2` | `var(--dsw-static-neutral-300)` | `var(--dsw-static-neutral-550)` |
| `--dsw-alias-state-business-tertiary` | `var(--dsw-static-deepseek-100)` | `var(--dsw-static-deepseek-800)` |
| `--dsw-alias-code-diff-added` | `var(--dsw-static-green-500-a08)` | `var(--dsw-static-green-500-a12)` |
| `--dsw-alias-code-diff-deleted` | `var(--dsw-static-red-600-a08)` | `var(--dsw-static-red-400-a12)` |
| `--dsw-alias-file-diff-added-bg` | `rgb(230, 244, 231)` | `rgb(31, 49, 36)` |
| `--dsw-alias-file-diff-added-gutter` | `rgb(237, 247, 237)` | `rgb(19, 32, 22)` |
| `--dsw-alias-file-diff-added-marker` | `rgb(1, 162, 65)` | `rgb(65, 201, 119)` |
| `--dsw-alias-file-diff-deleted-bg` | `rgb(252, 230, 226)` | `rgb(60, 31, 27)` |
| `--dsw-alias-file-diff-deleted-gutter` | `rgb(253, 236, 233)` | `rgb(40, 19, 14)` |
| `--dsw-alias-file-diff-deleted-marker` | `rgb(186, 39, 35)` | `rgb(250, 66, 62)` |
| `--dsw-alias-state-done-primary` | `var(--dsw-static-violet-600)` | `var(--dsw-static-violet-400)` |
| `--dsw-alias-state-error-primary` | `var(--dsw-static-red-600)` | `var(--dsw-static-red-400)` |
| `--dsw-alias-state-success-primary` | `var(--dsw-static-green-500)` | `var(--dsw-static-green-500)` |
| `--dsw-alias-state-success-secondary` | `var(--dsw-static-green-400)` | `var(--dsw-static-green-400)` |
| `--dsw-alias-state-success-tertiary` | `var(--dsw-static-green-100)` | `var(--dsw-static-green-900)` |
| `--dsw-alias-state-warn-label` | `var(--dsw-static-amber-600)` | `var(--dsw-static-amber-600)` |
| `--dsw-alias-state-warn-primary` | `var(--dsw-static-amber-500)` | `var(--dsw-static-amber-500)` |
| `--dsw-alias-state-warn-secondary` | `var(--dsw-static-amber-400)` | `var(--dsw-static-amber-400)` |
| `--dsw-alias-state-warn-tertiary` | `var(--dsw-static-amber-100)` | `var(--dsw-static-amber-900)` |
| `--dsw-alias-switch-thumb` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-400)` |
| `--dsw-alias-toast-action` | `var(--dsw-static-deepseek-400)` | `var(--dsw-static-deepseek-400)` |
| `--dsw-alias-toast-bg` | `var(--dsw-static-neutral-bluish-800)` | `var(--dsw-static-neutral-bluish-750)` |
| `--dsw-alias-tooltip-bg` | `var(--dsw-static-neutral-bluish-850)` | `var(--dsw-static-neutral-bluish-750)` |
| `--dsw-alias-tooltip-key-bg` | `color-mix(in srgb, var(--dsw-alias-tooltip-bg), white 18%)` | `color-mix(in srgb, var(--dsw-alias-tooltip-bg), white 18%)` |
| `--dsw-alias-trajectory-accent` | `var(--dsw-static-blue-500)` | `var(--dsw-static-blue-500)` |
| `--dsw-alias-turn-trigger-bg` | `var(--dsw-alias-markdown-code-block)` | `var(--dsw-alias-interactive-bg-hover)` |
| `--dsw-alias-turn-trigger-bg-hover` | `var(--dsw-alias-interactive-bg-hover)` | `var(--dsw-alias-interactive-bg-active)` |
| `--dsw-specific-bubble-highlight` | `var(--dsw-static-deepseek-200)` | `var(--dsw-static-neutral-bluish-750)` |
| `--dsw-specific-bubble` | `var(--dsw-static-deepseek-50)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-specific-file-upload-track` | `rgba(0, 0, 0, 0.08)` | `rgba(0, 0, 0, 0.08)` |
| `--dsw-specific-sidebar-right-flash` | `var(--dsw-alias-brand-primary-new-colorprimary-new-color)` | `var(--dsw-static-neutral-00)` |
| `--dsw-menu-surface-fill` | `rgba(252, 253, 254, 0.7)` | `rgba(48, 49, 54, 0.64)` |
| `--dsw-alias-menu-group-header-fill` | `rgba(248, 249, 250, 0.94)` | `rgba(48, 49, 54, 0.94)` |
| `--dsw-specific-menu` | `var(--dsw-menu-surface-fill)` | `var(--dsw-menu-surface-fill)` |
| `--dsw-specific-sidebar-nav-item-active-accent` | `var(--dsw-static-deepseek-100)` | `var(--dsw-static-neutral-bluish-800)` |

### 2.3 语义分层约定

| 层 | token | 说明 |
| --- | --- | --- |
| 底色 | `--dsw-alias-bg-base` / `-layer-1..3` / `-overlay` | 页面底 → 逐级抬高（暗 875→850→800；亮三层全白，靠阴影分离） |
| 遮罩 | `--dsw-alias-bg-mask-1..3` / `-mask-photo` / `-mask-drop` | 常规弹层 / 轻 / 重 / 看图 / 拖放区 |
| 文字 | `--dsw-alias-label-primary` / `-secondary` / `-tertiary` / `-caption` / `-dimmed` / `-on-color` | 四级灰阶 + 反白 |
| 边框 | `--dsw-alias-border-l1..l4` | 亮 `0.04/0.1/0.12/0.16` 黑透明度；暗 `0.06/0.12/0.16/0.2` 白透明度 |
| 交互态 | `--dsw-alias-interactive-bg-hover` / `-active` / `-hover-accent` / `-hover-danger` / `-hover-solid` | 用叠加色，不改底色 token |
| 状态 | `--dsw-alias-state-success/warn/error/done/idle-*` | 各 primary/secondary/tertiary 三级 |
| 选中 | `--dsw-alias-bg-multi-select` / `--dsw-alias-border-selected` | 选中行底 + 选中描边 |

**两个必踩的坑（实测，别猜）**：① `--dsw-alias-brand-primary` **不是蓝色**——亮 `var(--dsw-static-neutral-bluish-1000)`（近黑）、暗 `var(--dsw-static-neutral-bluish-50)`（近白），它是主按钮实心色；蓝色强调是 `--dsw-alias-state-business-primary`（亮 deepseek-500 / 暗 deepseek-400），链接 `--dsw-alias-link`，信息按钮 `--dsw-alias-button-info-fill`。② 变量名带重复词、照抄别改名：`--dsw-alias-brand-primary-new-colorprimary-new-color`（亮 `rgb(65, 118, 230)` :204 / 暗 `var(--dsw-static-deepseek-450)` :356），Figma 导出产物。

## 3. 尺寸

### 3.1 圆角与曲率

- 档位（`theme/src/styles/base.css:19-24`）：`--dsw-radius-xs: 4px`、`-sm: 8px`、`-md: 12px`、`-lg: 16px`、`-xl: 20px`、`-panel: 28px`。用法：图标按钮 4（FontSizeRow.module.css:126,152）、chip/小按钮 8（InputBar.module.css:367）、输入框与步进器 12（FontSizeRow.module.css:69）、卡片 16、分段控件 20（AppearanceRow.module.css:41）、输入条面板 28（InputBar.module.css:72,110）。
- 全圆用字面 `999px`（`scrollbar.css:98` thumb、`InputBar.module.css:342` 胶囊按钮）。
- 平滑曲率：`@supports (corner-shape: superellipse(1.5))` 下 `--dsw-corner-shape: superellipse(1.5)` 套到 `*, *::before, *::after`（corner-shape.css:18-27）；全圆元素必须自己写 `corner-shape: round` 抵消（corner-shape.css:13-17、scrollbar.css:99）。

### 3.2 边框宽度

- 发丝线 `--dsh-hairline-width` 由 JS 按 DPR 算 `max(1, floor(0.5 × dpr)) / dpr` px（`theme/src/client/styles.ts:29-33`）：1x 屏 1px、2x 屏 0.5px。组件里直接写字面 `0.5px`（`AppearanceRow.module.css:40` `border: 0.5px solid var(--dsw-alias-border-l4)`）。浮层描边画进 box-shadow、组件 `border: 0` 不占布局：`--dsw-elevation-stroke: 0 0 0 0.5px var(--dsw-elevation-stroke-color)`（gradient-shadow-text.css:33-42）。没有 1px / 2px 边框 token。

### 3.3 阴影（`theme/src/styles/gradient-shadow-text.css`）

- 投影档：`--dsw-shadow-lv1: 0 2px 4px 0 rgba(0, 0, 0, 0.05)`（:7）、`-lv1-blur: 0 4px 12px 0 rgba(0, 0, 0, 0.02)`（:8）、`-lv2: 0 4px 12px 0 rgba(0, 0, 0, 0.02), 0 2px 8px 0 rgba(0, 0, 0, 0.04)`（:9）、`-lv3: 0 0 1px 0 rgba(0, 0, 0, 0.2), 0 0 4px 0 rgba(0, 0, 0, 0.02), 0 12px 32px 0 rgba(0, 0, 0, 0.08)`（:10-11）。
- 描边+投影三件套：`-panel: var(--dsw-elevation-stroke), 0 3px 8px 0 rgba(0, 0, 0, 0.03), 0 0 16px 0 rgba(0, 0, 0, 0.02)`（:36-37）、`-prominent: …, 0 3px 8px 0 rgba(0, 0, 0, 0.04), 0 0 20px 0 rgba(0, 0, 0, 0.05)`（:38-39）、`-soft: …, 0 4px 16px 0 rgba(0, 0, 0, 0.03), 0 0 24px 0 rgba(0, 0, 0, 0.03)`（:40-41）。

- 描边色 `--dsw-elevation-stroke-color: var(--dsw-alias-border-l4)`（:19）；菜单面重绑最浅的 l1、输入框重绑 l2（:12-18），暗色菜单面改 l3（:25-27）。菜单毛玻璃 `--dsw-menu-backdrop-filter: blur(40px) saturate(150%)`（:22）；遮罩默认不模糊 `--dsw-mask-blur: none`（:21）。

### 3.4 间距

**没有 spacing token 刻度**（全仓 450 个 `--dsw-*` 声明中无 `space/spacing/gap` 族），惯用值为字面量：`2px`（FontSizeRow.module.css:97）、`4px`（AppearanceRow.module.css:38）、`8px`（AppearanceRow.module.css:9,24、FontSizeRow.module.css:10,59）、`12px 6px`（AppearanceRow.module.css:68）、`16px 0`（AppearanceRow.module.css:10、FontSizeRow.module.css:11 设置行上下留白）、`20px 32px`（AppearanceRow.module.css:39 分段控件容器）。

### 3.5 控件高度

- 主流控件高度 `36px`：按钮（`all/dsh-client-ui-settings-account/src/client/SignInDialog.module.css:12` `.primaryButton, .secondaryButton { … height: 36px; border-radius: var(--dsw-radius-md); font-size: 14px; line-height: 22px }`）、开关（`PluginManagerPage.module.css:540` 注释「Switch.module.css owns the 36px switch」）、步进器（`FontSizeRow.module.css:68`）、输入条 `min-height: 36px`（`InputBar.module.css:192`）、输入条面板 `min-height: 52px`（:260）；圆形图标按钮 `32px` / `28px`（:340 / :364）。`height: 36px` 在抽取件里共 42 处。**未确认**：`primitives` 基础件自身的默认尺寸（不随包分发 CSS，`index.txt` 全文 0 命中 `ui-primitives`），要精确默认值只能读运行时计算样式。

### 3.6 焦点环（`theme/src/styles/focus.css`）

- 环宽 `--dsw-focus-ring-width: 2px`（:5）；`:focus-visible` 设 `outline-color: var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary))` + `outline-width: var(--dsw-focus-ring-width)`（:12-15）。**从不声明 outline-style**：控件关掉 outline 就真的不画（:8-11）。指针模态抑制：`html[data-input-modality='pointer'] body :focus-visible:not(:read-write)` 环色 transparent（:20-22）。自管焦点：`[data-dsh-automatic-focus]:focus` → `outline: none`（base.css:37-39）。偏移由组件自己给，密集表格 / 工具栏可保留 1px 环（:3）。

## 4. 滚动条（`theme/src/styles/scrollbar.css`）

- 宽度 `--dsh-scrollbar-width: 5px`（:42，竖横同值 :84-87）；轨道 `background: transparent` + `margin-block: var(--dsh-scrollbar-track-margin)`（默认 `0px`，:36-37, 91-94）。thumb：`border-radius: 999px` + `corner-shape: round` + `background-clip: content-box` + `border: var(--dsh-scrollbar-thumb-border) solid transparent`（默认 `0px`，:36, 96-102）。
- 常态 `--dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l1)` → 亮 `rgb(229, 229, 229)` / 暗 `rgb(60, 60, 61)`（:34, 275, 427）；hover `--dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l1)` → 亮 `rgb(212, 212, 212)` / 暗 `rgb(84, 85, 87)`（:35, 277, 429），仅 WebKit 路径且 `@media (hover: hover)`（:104-108）；`::-webkit-scrollbar-corner` 透明（:112-113）。抬高面（菜单 / 弹层 / 对话框）在自身上重绑 l2 对：亮 `rgb(229,229,229)` / `rgb(212,212,212)`，暗 `rgb(84,85,87)` / `rgb(101,103,107)`（:14-17, 276-278, 428-430）。
- 双路径互斥门 `@supports not selector(::-webkit-scrollbar)` 才走 Firefox 的 `scrollbar-width: thin` + `scrollbar-color`（:62-78）。不能无条件同时写——非 auto 的标准属性会让 Chromium/Safari 丢掉全部 `::-webkit-scrollbar*` 规则（含 hover，:45-61 实测注释）。规则写在 `body` 而非 `html`：`--dsw-alias-*` 声明在 body 上，var 只向下继承（:7-12）。

## 5. 主题机制

### 5.1 属性

- `data-ds-dark-theme` 落在 `body`、空值，首屏脚本 `toggleAttribute`（boot-theme.ts:43）、presenter `setAttribute(attr, '')` / `removeAttribute`（theme-presenter.ts:87-88）。
- `data-ds-theme-source` 落在 `html`，值 `light` / `dark` / `system`（boot-theme.ts:42、theme-presenter.ts:28,84-85）；`style="color-scheme"` 也落在 `html`（theme-presenter.ts:83）。

- 暗色选择器一律 `body[data-ds-dark-theme]`（design-platform.css:92,330），**不是 `html`**。`data-ds-theme-source` 供壳层用：Electron preload 转给 `nativeTheme.themeSource`，原生标题栏与 `prefers-color-scheme` 查询跟着走（theme-presenter.ts:19-27）。固定偏好（含注册主题）发布解析后的 scheme，只有 `system` 才发布 `system`（:84-85）。

### 5.2 首屏三步（`theme/src/boot-theme.ts`）

1. head 内联 CSS（:20-26）：`light` = `:root{color-scheme:light}body{background-color:#fff;--dsh-boot-bg:#fff}`；`dark` = 同结构换 `color-scheme:dark` + `#151517`；`system` = light 段 + `@media(prefers-color-scheme:dark){<dark 段>}`。
2. body 内联脚本（:36-44）：`system` 时用 `matchMedia('(prefers-color-scheme: dark)').matches` 解析 → 写 `html[data-ds-theme-source]`、`body[data-ds-dark-theme]`、3 个字号变量、3 个字体变量；插件接管后 presenter 按 snapshot 重写同一批属性 / 变量（theme-presenter.ts:81-104），并维护唯一 `meta[name="theme-color"]` = 计算后的 body 背景色（:106-109）。

### 5.3 跟随系统与持久化

- 运行时常驻 `matchMedia('(prefers-color-scheme: dark)')`（`theme/src/client/index.ts:209`），仅 `preference === 'system'` 时重发 `theme/change`（:213-216）；解析点 `preference === 'system' ? (media.matches ? 'dark' : 'light') : preference`（:401-404）。**不在 localStorage**：主题插件内 0 处 localStorage。持久化走 Host 的 user-settings 文档，命名空间 `ui-theme`（`theme/src/theme-settings.ts:11`），Host 侧注册为 schemastery Config（`theme/src/index.ts:40-48`）。
- 字段 7 个：`preference`（`light`/`dark`/`system`，默认 `system`）、`fontSize`、`codeFontSize`、`terminalFontSize`、`textFontFamily`、`codeFontFamily`、`terminalFontFamily`（theme-settings.ts:141-149；默认 :23, :59-63；字体默认 `''`）。写入：`host.set('preference', id)`（client/index.ts:266）、字号 `host.set(spec.field, px)`（:281）、字体 `host.set(FONT_FAMILY_FIELDS[role], list)`（:318），字体落库前经 `normalizeFontFamily` 去引号 / 反斜杠 / 尖括号 / 控制字符并给非通用族加双引号（theme-settings.ts:165-171）。启动回填：`bootstrapPreference` 读 `html[data-ds-theme-source]`（:445-450），`bootstrapFontSizes` / `bootstrapFontFamilies` 读 body 变量（:459-479），保证首屏与设置读回之间不闪。

## 6. 给另一个项目的落地建议

### 6.1 语义别名映射（组件只写别名）

| 别名 | 指向 `--dsw-*` | 别名 | 指向 `--dsw-*` |
| --- | --- | --- | --- |
| `--surface` | `--dsw-alias-bg-base` | `--fg-subtle` | `--dsw-alias-label-tertiary` |
| `--surface-raised` | `--dsw-alias-bg-layer-1` | `--line` | `--dsw-alias-border-l2` |
| `--surface-overlay` | `--dsw-alias-bg-overlay` | `--line-strong` | `--dsw-alias-border-l4` |
| `--fg` | `--dsw-alias-label-primary` | `--accent` | `--dsw-alias-state-business-primary`（**蓝色强调，不是 brand-primary**） |
| `--fg-muted` | `--dsw-alias-label-secondary` | `--accent-hover` | `--dsw-alias-button-info-hover` |
| `--danger` | `--dsw-alias-state-error-primary` | `--hover` | `--dsw-alias-interactive-bg-hover` |
| `--success` | `--dsw-alias-state-success-primary` | `--active` | `--dsw-alias-interactive-bg-active` |
| `--warn` | `--dsw-alias-state-warn-primary` | `--selected` | `--dsw-alias-bg-multi-select` |
| `--mask` | `--dsw-alias-bg-mask-1` | | |

### 6.2 可直接抄的两个块

保留 `--dsw-*` 变量名（便于跟 DSH 版本比对同步），只把选择器从 `body` 换成 `:root` / `[data-theme='dark']`。

```css
:root {
  /* 静态色（§2.1 核心档） */
  --dsw-static-neutral-bluish-00: rgb(255, 255, 255); --dsw-static-neutral-bluish-50: rgb(249, 250, 251);
  --dsw-static-neutral-bluish-60: rgb(245, 246, 247); --dsw-static-neutral-bluish-100: rgb(235, 238, 242);
  --dsw-static-neutral-bluish-150: rgb(233, 236, 242); --dsw-static-neutral-bluish-300: rgb(207, 211, 214);
  --dsw-static-neutral-bluish-700: rgb(97, 102, 107); --dsw-static-neutral-bluish-875: rgb(35, 35, 36);
  --dsw-static-neutral-bluish-950: rgb(21, 21, 23); --dsw-static-neutral-bluish-1000: rgb(15, 17, 21);
  --dsw-static-deepseek-400: rgb(122, 170, 255); --dsw-static-deepseek-500: rgb(65, 118, 230);
  --dsw-static-amber-500: rgb(245, 158, 11); --dsw-static-green-500: rgb(34, 197, 94);
  --dsw-static-red-400: rgb(242, 90, 90); --dsw-static-red-600: rgb(236, 19, 19);
  --dsw-static-neutral-850: rgb(33, 33, 35);
  /* 字体（§1.1） */
  --dsh-font-family-text-default: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC',
    'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', Helvetica, Arial, sans-serif;
  --dsh-font-family-code-default: 'SF Mono', 'JetBrains Mono', 'Fira Code', Consolas,
    'Liberation Mono', Menlo, Courier, 'PingFang SC', 'Microsoft YaHei';
  --dsw-font-family: var(--dsh-font-family-text-default);
  --ds-font-family-code: var(--dsh-font-family-code-default);
  /* 语义（§2.2 核心） */
  --dsw-alias-bg-base: var(--dsw-static-neutral-bluish-00);
  --dsw-alias-bg-layer-1: var(--dsw-static-neutral-bluish-00);
  --dsw-alias-bg-overlay: var(--dsw-static-neutral-bluish-150);
  --dsw-alias-label-primary: var(--dsw-static-neutral-bluish-1000);
  --dsw-alias-label-secondary: var(--dsw-static-neutral-bluish-700);
  --dsw-alias-border-l2: rgba(0, 0, 0, 0.1);
  --dsw-alias-border-l4: rgba(0, 0, 0, 0.16);
  --dsw-alias-state-business-primary: var(--dsw-static-deepseek-500);
  --dsw-alias-state-success-primary: var(--dsw-static-green-500);
  --dsw-alias-state-warn-primary: var(--dsw-static-amber-500);
  --dsw-alias-state-error-primary: var(--dsw-static-red-600);
  --dsw-alias-interactive-bg-hover: rgba(38, 49, 72, 0.06);
  --dsw-alias-interactive-bg-active: rgba(38, 49, 72, 0.1);
  --dsw-alias-bg-multi-select: var(--dsw-static-neutral-bluish-60);
  --dsw-alias-bg-mask-1: rgba(0, 0, 0, 0.24);
  /* 尺寸（§3） */
  --dsw-radius-xs: 4px; --dsw-radius-sm: 8px; --dsw-radius-md: 12px;
  --dsw-radius-lg: 16px; --dsw-radius-xl: 20px; --dsw-radius-panel: 28px;
  --dsw-shadow-lv2: 0 4px 12px 0 rgba(0, 0, 0, 0.02), 0 2px 8px 0 rgba(0, 0, 0, 0.04);
  --dsw-focus-ring-width: 2px; --ds-transition-duration: 0.2s;
  --ds-ease-in-out: cubic-bezier(0.4, 0, 0.2, 1);
  --surface: var(--dsw-alias-bg-base);
  --fg: var(--dsw-alias-label-primary);
  --fg-muted: var(--dsw-alias-label-secondary);
  --line: var(--dsw-alias-border-l2);
  --accent: var(--dsw-alias-state-business-primary);

  color-scheme: light;
  background: var(--surface);
  color: var(--fg);
  font-family: var(--dsw-font-family);
}

[data-theme='dark'] {
  --dsw-static-neutral-bluish-60: rgb(249, 250, 251); /* 亮暗唯一的静态差异 */

  --dsw-alias-bg-base: var(--dsw-static-neutral-bluish-950);
  --dsw-alias-bg-layer-1: var(--dsw-static-neutral-bluish-875);
  --dsw-alias-bg-overlay: var(--dsw-static-neutral-bluish-700);
  --dsw-alias-label-primary: var(--dsw-static-neutral-bluish-50);
  --dsw-alias-label-secondary: var(--dsw-static-neutral-bluish-300);
  --dsw-alias-border-l2: rgba(255, 255, 255, 0.12);
  --dsw-alias-border-l4: rgba(255, 255, 255, 0.2);
  --dsw-alias-state-business-primary: var(--dsw-static-deepseek-400);
  --dsw-alias-state-error-primary: var(--dsw-static-red-400);
  --dsw-alias-interactive-bg-hover: rgba(255, 255, 255, 0.08);
  --dsw-alias-interactive-bg-active: rgba(255, 255, 255, 0.14);
  --dsw-alias-bg-multi-select: var(--dsw-static-neutral-850);
  --dsw-alias-bg-mask-1: rgba(0, 0, 0, 0.5);

  color-scheme: dark;
}
```

### 6.3 落地注意

1. **只声明一次**：`--dsw-*` 只写 `:root`（或 `body`），别在 html 与 body 同时声明——var 只向下继承，祖先替换完的值不会让后代重绑生效（scrollbar.css:7-12、gradient-shadow-text.css:29-32 两处踩坑注释）。
2. **主题属性名可换但要全局统一**：DSH 用 `data-ds-dark-theme`（空值）；改 `data-theme='dark'` 就得改所有选择器，别两个并存。
3. **深色不换色板**：静态色两套只差 1 个，深色靠重指语义 token；照这个结构抄，别维护两套色板。
4. **字重不要中间值**：正文 400 / 强调 500 / 标题 600–700（§1.4）。**数字列加 `tabular-nums`**（逐组件加，无全局开关）；**滚动条双路径**：只写 `::-webkit-scrollbar` 在 Firefox 无效，同时写 `scrollbar-width: thin` 会让 WebKit 丢掉 hover 态——照 §4 的 `@supports not selector(::-webkit-scrollbar)` 门抄。
