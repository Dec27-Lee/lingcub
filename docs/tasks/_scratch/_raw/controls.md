# 控件证据（按钮/输入/开关）

> 只读取证，素材 `data/_dsh-ui/`（DSH 安装包解出的 CSS）。行号即出处，片段保留 `var(--dsw-*)` 原样，可直接抄。

## 0 边界：primitives 的 CSS 不存在

- 按文件名全库筛 `Button|Switch|Input|Checkbox|Radio|Modal|Toast|Tag|Pill|Menu|Select|Textarea|Field`：命中 21 个**全是消费方**（`OpenTargetButton`、`ExpandButton`、`VoiceInput`、`InputBar`、`SubagentLimitsFields`、`PopupSelectView`、`MenuView`、`BaseMenu`、`CommitMenu`、`TaskMenu`、`AccountMenu`、`PermissionSelect`、`ModelSelect`、`CreatePluginMenuItem`、`EntryMenu`、`GoalCommandInputView`、`OnboardingModal`、`StatsPills`、`frontmatter-fields`、`QuoteSelection`）。`Button/Switch/Input/Checkbox.module.css` 均不存在。
- 本文几何**全部取自消费方自己写全的配方**（消费方为对齐 primitives 抄了同样数值）＋ token 值，不来自 primitives 本体。
- 反证：`PluginManagerPage.module.css:540` 写明「Switch.module.css owns the 36px switch」——证明 primitives 有 `Switch.module.css` 且开关高 36px，但该文件未分发。轨道/滑块几何**不可得**，不要编“40×24/44×24”这类数字。

## 1 按钮

### 1.1 36px 中号基座（filled / outline / danger 共用）

- 关键度量：高 36px / padding `0 14px` / radius 12px(`--dsw-radius-md`) / 14px + 22px / `box-sizing: border-box`（注释明说：应用无全局 border-box 重置，不加则描边变体比填充变体高 2px）。
- 出处：`data/_dsh-ui/all/dsh-client-ui-settings-models/src/client/ModelsSection.module.css:137-153`

```css
.primaryButton, .secondaryButton, .addButton {
  box-sizing: border-box;
  display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  height: 36px; padding: 0 14px;
  border: none; border-radius: var(--dsw-radius-md);
  font: inherit; font-size: 14px; line-height: 22px; cursor: pointer;
}
```

### 1.2 主按钮（filled）

- 关键度量：底 `--dsw-alias-button-primary-fill`(=`--dsw-alias-brand-primary`) / 字 `--dsw-alias-label-primary-foreground` / hover `--dsw-alias-button-primary-hover` / 无描边。
- 出处：`data/_dsh-ui/all/dsh-client-ui-settings-models/src/client/ModelsSection.module.css:155-164`；token `data/_dsh-ui/theme/src/styles/design-platform.css:216-218`（浅）、`:368-370`（深）

```css
.primaryButton { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }
@media (hover: hover) {
  .primaryButton:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
}
```

### 1.3 次按钮（outline）

- 关键度量：`0.5px` 描边 `--dsw-alias-border-l3` / 透明底 / 字 primary / hover 底 `--dsw-alias-interactive-bg-hover-solid`（同级 addButton 用 `--dsw-alias-interactive-bg-hover`）。**描边一律 0.5px，不是 1px**。
- 出处：`data/_dsh-ui/all/dsh-client-ui-settings-models/src/client/ModelsSection.module.css:166-182`

```css
.secondaryButton, .addButton {
  border: 0.5px solid var(--dsw-alias-border-l3);
  background: transparent; color: var(--dsw-alias-label-primary);
}
@media (hover: hover) {
  .secondaryButton:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-solid); }
}
```

### 1.4 危险按钮（红墨 + 红洗，无填充）

- 关键度量：高 36px / `0 14px` / radius 12px / 字 `--dsw-alias-state-error-primary` / hover 底 `--dsw-alias-interactive-bg-hover-danger`（浅 `rgba(236,19,19,.05)`，深 `rgba(242,90,90,.15)`）。
- 出处：`data/_dsh-ui/all/dsh-client-ui-settings-models/src/client/ModelsSection.module.css:184-205`；token `design-platform.css:242`、`:394`

```css
.dangerButton {
  box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center;
  height: 36px; padding: 0 14px; border: none; border-radius: var(--dsw-radius-md);
  background: transparent; color: var(--dsw-alias-state-error-primary);
  font: inherit; font-size: 14px; line-height: 22px; cursor: pointer;
}
@media (hover: hover) { .dangerButton:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-danger); } }
```

### 1.5 图标按钮 · 28×28 方形幽灵（收起态 36×36）

- 关键度量：28×28 / radius 8px / 无边框 / 透明底 / 墨 `--dsw-alias-label-caption`→hover `--dsw-alias-label-secondary` / hover 底 `--dsw-alias-interactive-bg-hover` / active 底 `--dsw-alias-interactive-bg-active` / disabled `.5` + `cursor: default`。侧栏收起态 36×36 + radius 12px + 墨 primary。
- 出处：`data/_dsh-ui/all/dsh-client-ui-plugin-manager/src/client/PluginManagerPage.module.css:588-616`；`data/_dsh-ui/all/dsh-client-ui-sidebar/src/client/SidebarRoot.module.css:353-373`、`:382-387`

```css
.iconButton {
  display: inline-flex; align-items: center; justify-content: center;
  width: 28px; height: 28px; border: 0;
  border-radius: var(--dsw-radius-sm); background: transparent;
  color: var(--dsw-alias-label-caption); cursor: pointer;
}
.iconButton:active:not(:disabled) { background: var(--dsw-alias-interactive-bg-active); }
.iconButton:disabled { opacity: .5; cursor: default; }
```

### 1.6 圆形主按钮 · 32×32（发送 / 附件）

- 关键度量：32×32 / `999px` + `corner-shape: round` / 发送底 `--dsw-alias-button-info-fill`（深蓝，双主题不变）/ 图标 `--dsw-alias-label-on-color`（双主题恒白）/ hover `--dsw-alias-button-info-hover` / 过渡 `background-color 100ms ease` / disabled `.4`。附件键同径，底 `--dsw-specific-selector`，hover `--dsw-alias-interactive-bg-hover-solid`，disabled `.5`。
- 出处：`data/_dsh-ui/all/dsh-client-ui-conversation/src/client/skeleton/InputBar.module.css:394-426`、`:334-358`

```css
.primary {
  display: grid; place-items: center; flex: none;
  width: 32px; height: 32px; border: none;
  border-radius: 999px; corner-shape: round;
  background: var(--dsw-alias-button-info-fill); color: var(--dsw-alias-label-on-color);
  cursor: pointer; transition: background-color 100ms ease;
}
.primary:disabled { opacity: .4; cursor: default; }
```

### 1.7 大号主行按钮 · 38px（侧栏「新建会话」完整配方）

- 关键度量：高 38px / padding `8px 12px` / radius 12px / `0.5px` 描边 `--dsw-alias-border-l3` / 底 `--dsw-alias-button-elevated-fill` / 字 primary 14px+22px 500 / hover 底 `--dsw-alias-button-floating-hover` / `overflow: hidden` + `container-type: inline-size`（窄容器切图标态）。
- 出处：`data/_dsh-ui/all/dsh-client-ui-sidebar/src/client/SidebarRoot.module.css:443-473`

```css
.newSession {
  container-type: inline-size; position: relative; flex: 1 1 auto; min-width: 0;
  display: flex; align-items: center; justify-content: center; gap: 0;
  height: 38px; padding: 8px 12px; margin: 0; box-sizing: border-box;
  border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-button-elevated-fill); color: var(--dsw-alias-label-primary);
  font-size: 14px; font-weight: 500; line-height: 22px; cursor: pointer; overflow: hidden;
}
```

### 1.8 幽灵 chip · 28px（模式/权限/模型触发器通用壳）

- 关键度量：高 28px / radius 8px / 无边框 / 透明底 / 13px + 20px / 墨 secondary / hover `--dsw-alias-interactive-bg-hover` / 字重 400（模型）或 500（权限、worktree）。
- 出处：`data/_dsh-ui/all/dsh-client-ui-model-selection/src/client/ModelSelect.module.css:7-33`（注释带 figma 313:14108）；`data/_dsh-ui/all/dsh-experimental-client-ui-forge/src/client/WorktreeToggle.module.css:13-31`

```css
.trigger {
  display: flex; align-items: center; gap: 4px; min-width: 0; max-width: 360px;
  height: 28px; padding: 0 4px 0 8px;
  border: none; border-radius: var(--dsw-radius-sm); outline: none;
  background: transparent; color: var(--dsw-alias-label-secondary);
  font-size: 13px; line-height: 20px; font-weight: 400; cursor: pointer;
}
```

## 2 输入类

### 2.1 文本框 · 40px（表单主尺寸）

- 关键度量：高 40px / padding `0 14px` / radius 12px / `0.5px` 描边 `--dsw-alias-border-l4` / 底 `--dsw-alias-bg-layer-3` / 13px / `outline: none` 自绘边框；focus 边框与内阴影转 `--dsw-alias-state-business-primary`；`aria-invalid='true'` 边框转 error 且去内阴影。
- 出处：`data/_dsh-ui/all/dsh-client-ui-plugin-manager/src/client/PluginManagerPage.module.css:783-810`

```css
.installField input[type='text'] {
  height: 40px; padding: 0 14px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md); outline: none;
  background: var(--dsw-alias-bg-layer-3);
  font: inherit; font-size: 13px; color: var(--dsw-alias-label-primary);
}
.installField input[type='text']:focus { border-color: var(--dsw-alias-state-business-primary); box-shadow: inset 0 0 0 0.5px var(--dsw-alias-state-business-primary); }
```

### 2.2 文本框 · 44px（对话框内，大圆角）

- 关键度量：高 44px / padding `7px 14px` / radius 16px(`--dsw-radius-lg`) / `0.5px` 描边 l4 / 透明底 / 14px + 22px / placeholder `--dsw-alias-label-caption`。**对话框 44px+16px，页面表单 40px+12px**。
- 出处：`data/_dsh-ui/all/dsh-client-ui-directory-picker-browse/src/client/DirectoryBrowser.module.css:432-448`

```css
.createInput {
  box-sizing: border-box; width: 100%; height: 44px; padding: 7px 14px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-lg); outline: none; background: transparent;
  font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-primary);
}
```

### 2.3 textarea · 72px 起，可纵向拉伸

- 关键度量：`min-height: 72px` / padding `8px 10px` / radius 12px / `0.5px` 描边 l4 / 底 `--dsw-alias-bg-layer-1` / 13px / `line-height: 1.7` / `resize: vertical` / focus 用 **1px** outline + `offset: 1px`（比按钮 2px 细）。
- 出处：`data/_dsh-ui/all/dsh-client-ui-creation-recommendations/src/client/Card.module.css:27-29`

```css
.customLocation textarea {
  box-sizing: border-box; width: 100%; min-height: 72px; resize: vertical;
  padding: 8px 10px; border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 1.7;
}
```

### 2.4 select 触发器 · 原生 `<select>` 做成 chip（28px）

- 关键度量：高 28px / `padding: 0 20px 0 8px`（右侧 20px 给箭头）/ radius 8px / `appearance: none` / 透明底 / 13px+20px / 字重 500 / 箭头为内联 SVG 背景图 `12px 12px`，`background-position: right 4px center`。
- 出处：`data/_dsh-ui/all/dsh-client-ui-conversation/src/client/skeleton/InputBar.module.css:360-392`

```css
.select {
  max-width: 220px; height: 28px; padding: 0 20px 0 8px;
  border: none; border-radius: var(--dsw-radius-sm); outline: none;
  background-color: transparent;
  background-image: url("data:image/svg+xml,...");   /* 12×12 箭头，见出处 */
  background-repeat: no-repeat; background-position: right 4px center; background-size: 12px 12px;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px; line-height: 20px; font-weight: 500; appearance: none;
}
```

### 2.5 checkbox · 原生 14×14

- 关键度量：14×14 / `margin: 0` / `accent-color: var(--dsw-alias-brand-primary)` / `cursor: inherit` / 自身 `:focus-visible { outline: none }`，焦点环由父 chip `:has(...)` 承担。
- 出处：`data/_dsh-ui/all/dsh-experimental-client-ui-forge/src/client/WorktreeToggle.module.css:82-104`

```css
.checkbox {
  flex: none; width: 14px; height: 14px; margin: 0;
  accent-color: var(--dsw-alias-brand-primary); cursor: inherit;
}
.checkbox:focus-visible { outline: none; }
.toggle:has(.checkbox:focus-visible) { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 2px; }
```

### 2.6 checkbox · 自绘（14×14 盒 + 20px 座位）

- 关键度量：座位 20×20（`flex: 0 0 20px`）；盒 14×14 / `0.5px` 描边 l4 / radius 4px(`--dsw-radius-xs`) / 过渡 `background-color 120ms ease, border-color 120ms ease`；选中盒底与描边转 `--dsw-alias-label-primary`、勾墨 `--dsw-alias-label-primary-foreground`（双主题反转）。
- 出处：`data/_dsh-ui/all/dsh-client-ui-user-questions/src/client/QuestionComposer.module.css:309-345`

```css
.checkbox { display: grid; place-items: center; flex: 0 0 20px; width: 20px; height: 20px; margin-top: 2px; }
.checkbox::before {
  content: ''; grid-area: 1 / 1; width: 14px; height: 14px;
  border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-xs);
  transition: background-color 120ms ease, border-color 120ms ease;
}
.checkboxChecked::before { border-color: var(--dsw-alias-label-primary); background: var(--dsw-alias-label-primary); }
```

### 2.7 switch · 只有外箱与配色，几何不可得

- 关键度量（可证部分）：**开关本体高 36px**（消费方预留空位时注明）；包裹行 `height: 28px; padding: 0 4px; gap: 6px`；开关可把整行作为命中区（`position: static` + `::after` 铺满父行）。轨道/滑块宽高与位移**无证据**。
- 唯一相关 token：`--dsw-alias-switch-thumb`（浅色 `--dsw-static-neutral-bluish-00` 即白，深色 `--dsw-static-neutral-bluish-400`）；**轨道底色 token 不存在**。
- 出处：`data/_dsh-ui/all/dsh-client-ui-plugin-manager/src/client/PluginManagerPage.module.css:540-544`；`data/_dsh-ui/all/dsh-experimental-client-ui-forge/src/client/ReviewControls.module.css:146-156`；`data/_dsh-ui/all/dsh-client-ui-agent-team/src/client/TeamModeToggle.module.css:86-97`；token `data/_dsh-ui/theme/src/styles/design-platform.css:300`、`:452`

```css
.switch { display: inline-flex; flex: none; align-items: center; gap: 6px; height: 28px; padding: 0 4px; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.row .toggle { position: static; flex: none; }
.toggle::after { content: ''; position: absolute; inset: 0; border-radius: var(--dsw-radius-md); }
/* 36px 是开关本体高度（primitives Switch.module.css，未分发）——轨道/滑块须另行设计 */
```

## 3 交互约定

### 3.1 焦点环：宽度、颜色、何时透明

- 关键度量：宽度 token `--dsw-focus-ring-width: 2px`；颜色 `var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary))`（浅 `--dsw-static-deepseek-500`，深 `--dsw-static-deepseek-400`）；只画在 `:focus-visible`；**指针模态下对非可编辑控件把环设透明**，可编辑控件点击也给环。
- 出处：`data/_dsh-ui/theme/src/styles/focus.css:4-22`；颜色 token `data/_dsh-ui/theme/src/styles/design-platform.css:279`、`:431`

```css
:root { --dsw-focus-ring-width: 2px; }
:focus-visible { outline-color: var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-width: var(--dsw-focus-ring-width); }
html[data-input-modality='pointer'] body :focus-visible:not(:read-write) { --dsw-focus-ring-color: transparent; outline-color: transparent; }
```

- 三种画法：① `outline: 2px solid` + `offset: 2px`（独立按钮，`AccountSection.module.css:120-123`）；② `box-shadow: 0 0 0 2px`（描边按钮，避与 0.5px 描边打架，`ModelsSection.module.css:227-237`）；③ `outline` + `offset: -2px`（被父级 `overflow: hidden` 裁切的行内控件，环画在自身盒内，`SidebarRoot.module.css:375-380`）。`outline-offset` 全库 110 处：`2px` 最多，其次 `-2px`、`1px`、`3px`、`5px`（onboarding 卡片）。

### 3.2 hover / 状态过渡时长与曲线

- 关键度量：**主韵律 120ms ease**（背景/边框/字色）；**图标与文字淡入 100ms ease**；chevron 旋转 120–160ms ease；面板位移走 `--ds-transition-duration-slow`(0.3s) + `--ds-ease-in-out`(cubic-bezier(.4,0,.2,1))。
- hover 一律包 `@media (hover: hover)` 并与 `:not(:disabled)` 成对，触屏与禁用不触发（`ModelsSection.module.css:160-164`）。
- 出处：token `data/_dsh-ui/theme/src/styles/base.css:15-18`；120ms `data/_dsh-ui/all/dsh-client-ui-message-feedback/src/client/FeedbackDialog.module.css:27`；100ms `data/_dsh-ui/all/dsh-client-ui-conversation/src/client/skeleton/InputBar.module.css:407-409`；位移 `data/_dsh-ui/all/dsh-client-ui-layout/src/client/AppFrame.module.css:296`

```css
:root {
  --ds-ease-in-out: cubic-bezier(0.4, 0, 0.2, 1);
  --ds-transition-duration: 0.2s; --ds-transition-duration-fast: 0.1s; --ds-transition-duration-slow: 0.3s;
}
transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;  /* 按钮 */
transition: opacity 100ms ease;                                                       /* 图标墨 */
transition: transform var(--ds-transition-duration-slow) var(--ds-ease-in-out);        /* 面板 */
```

### 3.3 禁用 / 不可用态

- 关键度量：填充/文字按钮 `opacity: .4`；图标按钮 `opacity: .5`；整行/整卡禁用 `.5`；一律 `cursor: default`；改墨色方案用 `--dsw-alias-label-dimmed`。
- **`cursor: not-allowed` 全库仅 4 处**：`data/_dsh-ui/all/dsh-client-ui-conversation/src/client/skeleton/InputBar.module.css:248-251`（只读输入面）、`.../dsh-client-ui-plugin-market/src/client/DiscoverSection.module.css:216`、`.../dsh-client-ui-schedule/src/client/TaskMenu.module.css:131`、`.../dsh-client-ui-trajectory/src/client/TrajectoryToolbar.module.css:116`。
- `opacity: 0.x` 全库计数（211 个 `*.module.css`）：`0.4`×15 / `0.6`×13 / `0.5`×12 / `0.35`×3 / `0.45`×3。**禁用态只有 0.4 与 0.5 两个口径**，0.6 是次级字色不是禁用。

```css
.primaryButton:disabled, .secondaryButton:disabled, .dangerButton:disabled { opacity: 0.4; cursor: default; }
.iconButton:disabled, .deleteButton:disabled { opacity: 0.5; cursor: default; }
.inputDisabled { color: var(--dsw-alias-label-tertiary); cursor: not-allowed; }
.trigger:disabled { color: var(--dsw-alias-label-dimmed); cursor: default; }
```

### 3.4 危险操作确认（结构可证，文案原文不可得）

- 三种方式：① 独立确认对话框（`width: min(440px,100%)`、内容区 `overflow-y: auto` + `overscroll-behavior: contain`、正文 14px+22px secondary、段间 12px、错误行 error）；② 把主按钮 token 就地重绑成 error（不新增类名）；③ 危险文字按钮（红墨 + 30% 红描边变量 + 8% 红 hover 洗）。
- 限制：`dsh-client-ui-agent-team` 只分发了 `TeamDisableConfirmation.module.css`，**无 TSX，抄不到确认文案原文**。
- 出处：`data/_dsh-ui/all/dsh-client-ui-agent-team/src/client/TeamDisableConfirmation.module.css:3-32`；`data/_dsh-ui/all/dsh-client-ui-plugin-manager/src/client/PluginManagerPage.module.css:1413-1416`、`:652-658`

```css
.dialog { width: min(440px, 100%); max-height: 100%; }
.copy { min-width: 0; overflow-wrap: anywhere; color: var(--dsw-alias-label-secondary); font-size: 14px; line-height: 22px; }
.copy p + p { margin-top: 12px; }
/* ② 主按钮就地变红 */
.dangerButton { --dsw-alias-button-primary-fill: var(--dsw-alias-state-error-primary); --dsw-alias-button-primary-hover: var(--dsw-alias-state-error-primary); }
/* ③ 危险文字按钮的红洗变量 */
.danger { color: var(--dsw-alias-state-error-primary); --dsh-button-outline-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 30%, transparent); --dsw-alias-interactive-bg-hover: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); }
```

### 3.5 其他硬约定

- 尺寸阶梯（无独立片段，数字已核）：按钮 28px(`0 10px`/radius 8px/12-18) → 36px → 38px → 40px(对话框通栏主按钮)；输入 32px(`0 10px`/12px 圆角/13px) → 40px → 44px。出处 `.../dsh-client-ui-settings-models/src/client/ModelsSection.module.css:207-215`、`.../dsh-client-ui-plugin-manager/src/client/PluginManagerPage.module.css:1079-1090`、`:1107-1112`。
- 第二个 textarea 形态：`min-height: 116px` / `max-height: 280px` / padding `12px 14px` / radius 16px / `field-sizing: content` + `resize: none` / 过渡 `border-color 120ms ease, box-shadow 120ms ease`，出处 `.../dsh-client-ui-message-feedback/src/client/FeedbackDialog.module.css:61-80`。
- select 触发器（自绘按钮版）的浮层：chevron `12px` + `transition: transform 120ms ease` + 展开 `rotate(180deg)`；弹层 `position: fixed` + CSS anchor、padding 4px、`min-width: min(240px,…)`、`max-height: min(360px, calc(100dvh - 96px))`，行 `padding: 5px 7px` + radius 12px + 12px 字（`.../dsh-client-ui-model-selection/src/client/ModelSelect.module.css:83-120`、`.../dsh-client-ui-commands/src/client/PopupSelectView.module.css:41-54`）。
- 可点行命中尺寸（不是控件本体）：设置行 34–36px；选项行 `min-height: 40px` + `padding: 8px 12px 8px 8px`；单选标签行 28px；时钟项 32px；紧凑/触屏 44px。出处 `.../dsh-client-ui-user-questions/src/client/QuestionComposer.module.css:243-269`、`.../dsh-client-ui-agent-team/src/client/TeamModeToggle.module.css:67-79`、`.../dsh-client-ui-schedule/src/client/ClockPicker.module.css:23-36`。
- 原生 radio 16×16（`accent-color: var(--dsw-alias-brand-primary)`，标签行 `min-height: 28px`）与 segmented 控件（轨 28px/`padding 2px`/radius 12px，段 24px/radius 8px/选中 `--dsw-elevation-soft`）：`.../dsh-experimental-client-ui-forge/src/client/SubmitReview.module.css:12-15`、`.../ReviewControls.module.css:3-40`。
- hover 底色三档：`--dsw-alias-interactive-bg-hover`（`rgba(38,49,72,.06)`，最常用）/ `--dsw-alias-interactive-bg-hover-solid` / `--dsw-alias-interactive-bg-active`；浅色 `design-platform.css:240-244`，深色 `:392-396`。
- 圆角只有 6 档：`xs 4 / sm 8 / md 12 / lg 16 / xl 20 / panel 28`（`data/_dsh-ui/theme/src/styles/base.css:19-24`）；控件里出现的例外只有 `999px`（圆按钮/胶囊）、`10px`（时钟项、键帽）。
- 字号/行高三对：`12/18`（紧凑标签）、`13/20`（chip 与行内控件）、`14/22`（按钮、正文、对话框）。
