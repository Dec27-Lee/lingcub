# DSH UI 组件与页面规范（可抄版）

> 素材：`data/_dsh-ui/all/`（226 个 CSS Module，47 个 `@deepseek-ai/dsh-client-ui-*` 包）+ token 源头 `data/_dsh-ui/theme/src/styles/design-platform.css`。底稿见同目录 `_raw/*.md`。
> 每条给「用途 / 关键度量 / 可抄 CSS / 出处」。片段保留 `var(--dsw-*)` 原样，换肤只替换变量定义。
>
> **三条硬限制（不许越界推断）**
> 1. `@deepseek-ai/dsh-client-ui-primitives`（Button / Switch / Input / Modal / Menu / Toast / Tag / Pill 本体）CSS **未随安装包分发**。本文几何全来自「消费方自己写全的配方」＋「注释声明抄自 primitives 的配方」；标 ⚠ 处勿补数字。
> 2. 侧栏**展开列宽**由组件内联写入（`SidebarRoot.module.css:5-6` 注释 "inline width set by the component"），导出 CSS 无该值；只有收起态 **56px** 有据。**不要**写 264px。
> 3. 素材只含 `*.module.css`，**按钮文案与左右顺序无证据**；确认方式只证形态，不证措辞。

## 0. 底座 token

- 用途：圆角、动效、焦点、材质、交互填充的唯一来源。出处 `dsh-client-ui-theme/src/styles/base.css:15-24`、`:33-34`。
- 圆角只 6 档，例外仅 `999px`（圆钮/胶囊）与 `10px`（时钟项、键帽）。交互填充三档（浅/深）：`interactive-bg-hover` `rgba(38,49,72,.06)` / `rgba(255,255,255,.08)`；`-hover-solid` = `bluish-75` / `bluish-800`；`-hover-danger` `rgba(236,19,19,.05)` / `rgba(242,90,90,.15)` —— `design-platform.css:240-244`、`:392-396`。
- **0.5px 是全库唯一描边宽度**，要更淡换色阶（`l4→l3→l2→l1`），不换宽度。

```css
:root {
  --dsw-radius-xs: 4px;  --dsw-radius-sm: 8px;  --dsw-radius-md: 12px;
  --dsw-radius-lg: 16px; --dsw-radius-xl: 20px; --dsw-radius-panel: 28px;
  --ds-ease-in-out: cubic-bezier(0.4, 0, 0.2, 1);
  --ds-transition-duration: 0.2s;   /* fast 0.1s / slow 0.3s */
  --dsw-alias-settings-card-fill: var(--dsw-alias-bg-layer-2);
  --dsw-alias-settings-card-stroke: var(--dsw-alias-border-l4);
}
```

## 1. 按钮

### 1.1 36px 基座（filled / outline / danger 共用）

- 用途：页面与卡片里的标准动作按钮。关键度量：高 36 / `padding:0 14px` / `radius-md` / 14·22 / **必须 `box-sizing:border-box`**（出处注释：应用无全局重置，不加则描边变体比填充变体高 2px）。出处 `dsh-client-ui-settings-models/src/client/ModelsSection.module.css:137-153`。

```css
.primaryButton, .secondaryButton, .addButton {
  box-sizing: border-box;
  display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  height: 36px; padding: 0 14px;
  border: none; border-radius: var(--dsw-radius-md);
  font: inherit; font-size: 14px; line-height: 22px; cursor: pointer;
}
```

### 1.2 三个变体的配色

- 主：底 `button-primary-fill`（=`brand-primary`，浅 `bluish-1000`、深 `bluish-50`）、字 `label-primary-foreground`、hover `button-primary-hover`、无描边 —— 同上 `:155-164`、`design-platform.css:216-218`。
- 次（outline）：`0.5px` 描边 `border-l3`、透明底、hover 底 `interactive-bg-hover-solid` —— `:166-182`。
- 危险：字 `state-error-primary`、hover 底 `interactive-bg-hover-danger`；行内紧凑版 28 / `0 10px` / `radius-sm` / 12·18 —— `:184-225`。

```css
.primaryButton { background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground); }
.secondaryButton { border: 0.5px solid var(--dsw-alias-border-l3);
  background: transparent; color: var(--dsw-alias-label-primary); }
.dangerButton { background: transparent; color: var(--dsw-alias-state-error-primary); }
@media (hover: hover) {
  .primaryButton:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
  .secondaryButton:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-solid); }
  .dangerButton:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-danger); }
}
```

### 1.3 图标按钮（幽灵方形）

- 关键度量：28×28 / `radius-sm` / 无边框透明底 / 墨 caption→hover secondary / hover `interactive-bg-hover`、active `interactive-bg-active` / disabled `.5`+`cursor:default`；侧栏收起态 36×36 + `radius-md`。出处 `dsh-client-ui-plugin-manager/src/client/PluginManagerPage.module.css:588-616`、`dsh-client-ui-sidebar/src/client/SidebarRoot.module.css:353-387`。

```css
.iconButton {
  display: inline-flex; align-items: center; justify-content: center;
  width: 28px; height: 28px; border: 0; padding: 0;
  border-radius: var(--dsw-radius-sm); background: transparent;
  color: var(--dsw-alias-label-caption); cursor: pointer;
}
@media (hover: hover) { .iconButton:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); } }
.iconButton:active:not(:disabled) { background: var(--dsw-alias-interactive-bg-active); }
.iconButton:disabled { opacity: .5; cursor: default; }
```

### 1.4 其余三档（只列度量）

- 圆形主按钮 32×32（发送）：32 / `999px` + `corner-shape:round` / 底 `button-info-fill`（`deepseek-500/400`）/ 图标 `label-on-color`（恒白）/ 过渡 `background-color 100ms ease` / disabled `.4` —— `dsh-client-ui-conversation/src/client/skeleton/InputBar.module.css:394-426`。
- 38px 大行按钮（侧栏「新建会话」）：38 / `padding:8px 12px` / `radius-md` / `0.5px` 描边 `border-l3` / 底 `button-elevated-fill` / 14·22·500 / hover `button-floating-hover` —— `SidebarRoot.module.css:443-473`。
- 28px 幽灵 chip（模型/权限/模式触发器）：28 / `padding:0 4px 0 8px` / `radius-sm` / 13·20 / 墨 secondary / hover `interactive-bg-hover` —— `dsh-client-ui-model-selection/src/client/ModelSelect.module.css:7-33`（注释带 figma 313:14108）。

## 2. 输入类

### 2.1 文本框 40px（页面表单主尺寸）

- 关键度量：40 / `0 14px` / `radius-md` / `0.5px` 描边 `border-l4` / 底 `bg-layer-3` / 13 / `outline:none` 自绘；focus 边框 + `inset 0 0 0 0.5px` 双写转 `state-business-primary`；`aria-invalid` 转 error。出处 `PluginManagerPage.module.css:783-810`。

```css
input[type='text'] {
  height: 40px; padding: 0 14px; box-sizing: border-box; outline: none;
  border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-3);
  font: inherit; font-size: 13px; color: var(--dsw-alias-label-primary);
}
input[type='text']:focus {
  border-color: var(--dsw-alias-state-business-primary);
  box-shadow: inset 0 0 0 0.5px var(--dsw-alias-state-business-primary);
}
```

### 2.2 文本框 44px（对话框内）

- 关键度量：44 / `7px 14px` / `radius-lg`(16) / `0.5px` l4 / 透明底 / 14·22 / placeholder `label-caption`。**对话框 44+16，页面表单 40+12**。出处 `dsh-client-ui-directory-picker-browse/src/client/DirectoryBrowser.module.css:432-448`。

```css
.createInput {
  box-sizing: border-box; width: 100%; height: 44px; padding: 7px 14px;
  border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-lg);
  outline: none; background: transparent;
  font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-primary);
}
```

### 2.3 多行文本 / 下拉 / 复选 / 单选

- 多行文本：短版 `min-height:72px` / `8px 10px` / `radius-md` / 13 / `line-height:1.7` / `resize:vertical`（`dsh-client-ui-creation-recommendations/src/client/Card.module.css:27-29`）；长版 `min-height:116px; max-height:280px` / `12px 14px` / `radius-lg` / `field-sizing:content; resize:none`，过渡 `border-color 120ms ease, box-shadow 120ms ease`（`dsh-client-ui-message-feedback/src/client/FeedbackDialog.module.css:61-80`）。
- 下拉触发器（原生 `<select>` 做 chip）：28 / `padding:0 20px 0 8px`（右 20 给箭头）/ `radius-sm` / `appearance:none` / 13·20·500 / 箭头内联 SVG `12×12`、`background-position: right 4px center` —— `InputBar.module.css:360-392`。
- 复选：原生 14×14 + `accent-color: brand-primary`，自身 `:focus-visible{outline:none}` 由父 `:has()` 接管环（`dsh-experimental-client-ui-forge/src/client/WorktreeToggle.module.css:82-104`）；自绘版 20 座位 + 14×14 盒 / `0.5px` l4 / `radius-xs` / 120ms，选中反转成 `label-primary` 底 + `foreground` 勾（`dsh-client-ui-user-questions/src/client/QuestionComposer.module.css:309-345`）。
- 单选 16×16 + `accent-color`，标签行 `min-height:28px`；分段轨 28 / `padding:2px` / `radius-md`，段 24 / `radius-sm` / 选中 `--dsw-elevation-soft`（`.../SubmitReview.module.css:12-15`、`.../ReviewControls.module.css:3-40`）。

### 2.4 开关（⚠ 几何未取证）

- 可证：**本体高 36px** —— `PluginManagerPage.module.css:540` 原文「Switch.module.css owns the 36px switch」；包裹行 28 / `0 4px` / gap 6，开关可用 `::after` 把整行变命中区。唯一相关 token 是滑块色 `--dsw-alias-switch-thumb`（浅 `bluish-00` 白 / 深 `bluish-400`）；**轨道底色 token 不存在，轨道/滑块宽高与位移不可得**。出处 `ReviewControls.module.css:146-156`、`dsh-client-ui-agent-team/src/client/TeamModeToggle.module.css:86-97`、`design-platform.css:300`、`:452`。

```css
.switchRow { display: inline-flex; align-items: center; gap: 6px; height: 28px;
  padding: 0 4px; cursor: pointer; }
.switchRow .toggle { position: static; flex: none; }
.switchRow .toggle::after { content: ''; position: absolute; inset: 0;
  border-radius: var(--dsw-radius-md); }
```

## 3. 容器

### 3.1 设置卡片

- 关键度量：`0.5px` 描边 `settings-card-stroke`（=l4）/ `radius-xl` / `padding:12px 14px` / 纵 gap 16 / 底 `settings-card-fill`（=layer-2）。出处 `ModelsSection.module.css:55-63`。

```css
.card {
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  background: var(--dsw-alias-settings-card-fill);
  border-radius: var(--dsw-radius-xl);
  padding: 12px 14px; display: flex; flex-direction: column; gap: 16px;
}
```

### 3.2 设置分区 / 行 / 列表行

- 分区：纵栈 `gap:24px`、内容列 `max-width:720px`、标题 16·24·500、描述 14·22 `label-tertiary`、分区之间 `margin-top:32px` —— `ModelsSection.module.css:8-29`、`dsh-client-ui-settings-web-search/src/client/WebSearchCard.module.css:12-27`。
- 行栈容器负责去掉末行分隔线：`.section > [data-slot] > :last-child { border-bottom: none }` —— `dsh-client-ui-settings-general/src/client/GeneralSection.module.css:6-13`。
- 卡内二级面（不叠第二道描边）：`radius-lg` + 底 `bg-module-platform` + `padding:14px 16px`，嵌进已有卡时 `background:none; padding:0` —— `ModelsSection.module.css:241-248`。
- 页面级列表行：`margin:0 -8px` 让 hover 面外扩 / `radius-xl` / 行头 `padding:8px` gap 14 / 图标 48×48 `0.5px l3` `radius-lg` / 行间 gap 2 —— `PluginManagerPage.module.css:376-452`。

### 3.3 设置项行（左标题右控件）

- 关键度量：`padding:16px 0` / `border-bottom:0.5px l2` / `space-between` / gap 24 / 标题 14·20 / 描述 `margin-top:4px` 12·18 次级。出处 `dsh-client-ui-action-cards/src/client/SettingsRow.module.css:3-25`。变体（右侧 36px pill 选择器）：行 gap 8、左列 `padding-right:48px`（<768px→16）、pill `height:36` / `0 14px` / `radius-md` / 底 `bg-module-platform` —— `dsh-client-ui-chat/src/client/settings/PreferenceRow.module.css:5-58`。

```css
.row { display: flex; align-items: center; justify-content: space-between;
  gap: 24px; padding: 16px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
.title { font-size: 14px; line-height: 20px; }
.description { display: flex; align-items: center; gap: 4px; margin-top: 4px;
  color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
```

### 3.4 紧凑行（侧栏/会话行）

- 关键度量：`height:32px` / `radius-md` / `padding:0 8px` / 14·20，悬停与选中**同一底色**（靠底色而非分隔线区分）。出处 `dsh-client-ui-workspace/src/client/rows/Rows.module.css:3-28`、`:114-142`。

```css
.sessionRow { display: flex; align-items: center; height: 32px; box-sizing: border-box;
  border-radius: var(--dsw-radius-md); padding: 0 8px; cursor: pointer;
  color: var(--dsw-alias-label-primary); }
@media (hover: hover) { .sessionRow:hover { background-color: var(--dsw-alias-interactive-bg-hover); } }
.sessionRow.selected { background-color: var(--dsw-alias-interactive-bg-hover); }
```

### 3.5 表格

- 关键度量：`border-spacing:0; table-layout:fixed`；`th` sticky top0 z3 / `height:30px` / `0 8px` / `border-bottom:0.5px l2` / 底 `specific-sidebar-fill` / 12·500；`td` 同高同 padding / `border-bottom:0.5px l1`；行 hover `interactive-bg-hover`、选中 `-active`。**无斑马纹**（全库 `nth-child(even|odd)` 0 处）。出处 `dsh-client-ui-trajectory/src/client/TrajectoryTable.module.css:103-220`。

```css
.table { width: 100%; border-spacing: 0; table-layout: fixed;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.table th { position: sticky; top: 0; z-index: 3; box-sizing: border-box;
  height: 30px; padding: 0 8px; border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-tertiary); background: var(--dsw-specific-sidebar-fill);
  font-weight: 500; text-align: left; white-space: nowrap; }
.table td { box-sizing: border-box; height: 30px; padding: 0 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
```

### 3.6 0.5px 的三种写法

- 盒/行：`border(-bottom): 0.5px solid <token>`；侧栏行「透明边当内缩」：`border-inline: 3px solid transparent; background-clip: padding-box`（不吃宽度）；竖 hairline：`width:0.5px; background:<token>`。出处 `SettingsRow.module.css:9`、`Rows.module.css:8-10`、`dsh-client-ui-schedule/src/client/TaskManagerPage.module.css:1181-1189`。

## 4. 导航

### 4.1 侧栏收起态（唯一有明确列宽的状态）

- 关键度量：列宽 **56px** = 36 控件 + 2×10 侧内边距（注释直给 figma rail spec）/ `padding:18px 10px 6px` / 行 36×36 `radius-md` / 竖向节奏 12。出处 `SidebarRoot.module.css:40-45`、`:811-829`。

```css
.sidebarCollapsed { width: 56px; padding: 18px 10px 6px;
  display: flex; flex-direction: column; }
.sidebarCollapsed .row { width: 36px; height: 36px; border-radius: var(--dsw-radius-md); }
.sidebarCollapsed .list { gap: 12px; margin-bottom: 12px; }
```

### 4.2 侧栏展开态

- 关键度量：内边距 `6px 8px`；四个语义变量 `--dsh-sidebar-inline-padding:8 / row-padding:12 / label-gap:6 / paint-inset:3`；字号 14；行间 2px、组间 4px；**展开列宽未取证**（内联注入）。出处 `SidebarRoot.module.css:11-28`、`:648-669`。

```css
.sidebar {
  --pad-inline: 8px; --row-pad: 12px; --label-gap: 6px; --paint-inset: 3px;
  display: flex; flex-direction: column; padding: 6px var(--pad-inline);
  background: var(--dsw-specific-sidebar-fill); color: var(--dsw-alias-label-primary);
  font-size: 14px;
}
.sidebar .list { display: flex; flex-direction: column; gap: 2px; }
```

### 4.3 导航项（默认 / 悬停 / 选中 / 按下）

- 关键度量：高 **32px** / `radius-md`(12) / 行内边距 `start = 12-3+缩进`、尾 8 / 图标槽 16×20 / 14·22 / 悬停与选中**同一填充** `interactive-bg-hover` / 按下 `-active` / **无左侧指示条**（`sidebar-nav-item-active*` 只用于设置页导航底色与一个 badge）。出处 `Rows.module.css:3-28`、`:114-142`；`SidebarRoot.module.css:751-775`。

```css
.navRow {
  display: flex; align-items: center; gap: 6px; height: 32px; box-sizing: border-box;
  padding: 0 8px 0 calc(12px - 3px + var(--indent, 0px));
  border-inline: 3px solid transparent; background-clip: padding-box;
  border-radius: var(--dsw-radius-md); color: var(--dsw-alias-label-primary);
  font-size: 14px; line-height: 22px; cursor: pointer;
}
@media (hover: hover) { .navRow:hover { background-color: var(--dsw-alias-interactive-bg-hover); } }
.navRow.selected { background-color: var(--dsw-alias-interactive-bg-hover); }
```

### 4.4 设置页左栏导航（40px 档，唯一用「选中填充 token」的导航）

- 关键度量：高 40 / `radius-md` / `padding:9px 16px 9px 12px` / 列 212px、列间 gap 4 / 选中 `specific-sidebar-nav-item-active`（浅 `bluish-100` ≈ #EBEEF2、深 `bluish-750`）。出处 `dsh-client-ui-settings-general/src/client/SettingsRoot.module.css:111-202`、`design-platform.css:323-324`、`:474-475`。

### 4.5 分组标题 / 折叠按钮

- 侧栏分区头：高 36 / `radius-md` / 左内 12 / `label-tertiary` 12·20 / 标题 `max-width:45%` 截断（`dsh-client-ui-workspace/src/client/rows/WorkspaceBrowser.module.css:66-112`）。
- 面板分节头：`min-height:24px` / `0 6px` / 12·500 secondary（`dsh-client-ui-session-panel/src/client/SessionPanel.module.css:192-238`）。
- 折叠按钮：展开 28×28 `radius-sm`、收起 36×36 `radius-md`；焦点环 `outline-offset:-2px`（自身溢出裁切，环画内侧）；顶部条 52 / 右内 12 —— `SidebarRoot.module.css:203-215`、`:353-387`。

## 5. 浮层

### 5.1 对话框 · 设置面板（824×800，几何最完整）

- 关键度量：824×800（高 `min(800px, 100vh - 2×max(24px, overlay-top))`）/ `max-width:calc(100vw - 48px)` / 圆角 **28px**（`radius-panel`）/ 底 `bg-layer-2` / 阴影 `elevation-prominent` / 栅格 `212px | 1fr`，区域 `title header / nav options` / 头行 54。出处 `SettingsRoot.module.css:111-162`。

```css
.panel {
  display: grid; grid-template-columns: 212px minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-areas: 'title header' 'nav options';
  width: 824px; height: min(800px, calc(100vh - 2 * max(24px, var(--dsh-frame-overlay-top, 24px))));
  max-width: calc(100vw - 48px); border-radius: var(--dsw-radius-panel); overflow: hidden;
  background: var(--dsw-alias-bg-layer-2); box-shadow: var(--dsw-elevation-prominent);
}
.header { grid-area: header; display: flex; justify-content: space-between; gap: 8px;
  height: 54px; padding: 20px 14px 8px 10px; box-sizing: border-box; }
```

### 5.2 对话框 · 小卡（488 / 520 / 600 / 640 四档）

- 关键度量：宽 `min(488px,100%)`（反馈）/ `520`（分享）/ `600`（onboarding，pad 28）/ `640`（引导，高 `min(600px,100%)`）；头 `22px 24px 12px`、正文与底栏 `0 24px`、底栏右对齐 gap 8；主/次按钮 36 / `min-width:72px` / `radius-md`；反馈卡提交钮 44 / `radius-lg`。出处 `FeedbackDialog.module.css:4-8`、`:93-99`；`dsh-experimental-liveshare/src/client/ShareDialog.module.css:3-8`；`OnboardingModal.module.css:3-16`；`dsh-client-ui-agent-preset/src/client/PresetGuideDialog.module.css:3-67`。

```css
.dialog { width: min(488px, 100%); border-radius: var(--dsw-radius-panel); gap: 24px; }
.dialog .header { display: flex; align-items: center; justify-content: space-between;
  gap: 8px; padding: 22px 24px 12px; }
.dialog .body { padding: 0 24px; font-size: 14px; line-height: 22px; }
.dialog .actions { display: flex; justify-content: flex-end; align-items: center;
  gap: 8px; padding: 0 24px; }
.dialog .actions button { box-sizing: border-box; min-width: 72px; height: 36px;
  border-radius: var(--dsw-radius-md); font-size: 14px; line-height: 22px; }
```

### 5.3 遮罩 / 抽屉

- 遮罩：`bg-mask-1` 浅 `rgba(0,0,0,.24)` / 深 `rgba(0,0,0,.5)`；`backdrop-filter: var(--dsw-mask-blur)` = **none**（纯压暗，不糊）；顶边让开窗口 chrome —— `SettingsRoot.module.css:81-98`、`design-platform.css:186`、`:338`。
- 抽屉（`data-sidebar-drawer`）：本体 `inset:0 auto 0 0; z-index:71`，`translateX(0/-100%)` + `0.3s cubic-bezier(.4,0,.2,1)`，隐藏时 `visibility` 延迟同长；遮罩 z70、`bg-mask-1` + mask-blur、`opacity 0→1` 同曲线 —— `dsh-client-ui-layout/src/client/AppFrame.module.css:273-330`。

### 5.4 下拉菜单容器（毛玻璃卡，＝primitives 配方原文）

- 关键度量：`padding:4px` / `radius-lg`(16) / 面 `specific-menu`（浅 `rgba(252,253,254,.7)`、深 `rgba(48,49,54,.64)`）/ `backdrop-filter: blur(40px) saturate(150%)` / `border:0`，描边写进阴影（`elevation-stroke-color: border-l1` + `elevation-prominent`）/ min 144、max 360 / 触发下 4px / z100（portal 1100）。出处 `dsh-client-ui-schedule/src/client/TaskMenu.module.css:1-38`（注释原文「copied from the shared ui-primitives Menu.module.css」）。

```css
.menu {
  box-sizing: border-box; padding: 4px; display: flex; flex-direction: column;
  border: 0; border-radius: var(--dsw-radius-lg);
  background: var(--dsw-specific-menu); backdrop-filter: var(--dsw-menu-backdrop-filter);
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
  box-shadow: var(--dsw-elevation-prominent);
  min-width: min(144px, calc(100vw - 24px)); max-width: min(360px, calc(100vw - 24px));
  position: absolute; top: calc(100% + 4px); left: 0; z-index: 100;
}
```

### 5.5 菜单项 / 分组标题 / 分隔线 / 危险项

- 关键度量：行 `min-height:34` / `6px 8px` / `radius-md` / 13·20 / gap 6 / 图标 14；悬停与键盘高亮**同一填充**（键盘态不出环）；选中用尾部 14px 勾、不改底色；危险项 `state-error-primary` + `interactive-bg-hover-danger`；分组标题 11·15；分隔线 `0.5px`、`margin:3px 2px`、连续两条合并；账号菜单例外（行 40 / `8px 10px` / 14·22）。出处 `TaskMenu.module.css:97-208`、`dsh-client-ui-input-trigger/src/client/MenuView.module.css:52-87`。

```css
.item { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 34px;
  padding: 6px 8px; border: none; border-radius: var(--dsw-radius-md); background: transparent;
  font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary); text-align: left; }
@media (hover: hover) { .item:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); } }
.item:focus-visible { background: var(--dsw-alias-interactive-bg-hover); outline: none; }
.item:disabled { opacity: .4; cursor: not-allowed; }
.label { padding: 6px 8px; font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-tertiary); }
.separator { height: .5px; margin: 3px 2px; background: var(--dsw-alias-border-l2); }
```

### 5.6 提示条 toast（⚠ 几何未取证）

- 可证：底 `toast-bg`（浅 `bluish-800`、深 `bluish-750`）、字 `toast-label`=`bluish-00`、动作 `toast-action`=`deepseek-400`（注释：为深底可读性从平台 `rgb(103,158,254)` 提亮）；层级高于菜单与遮罩。**圆角/内边距/字号/位置无证据，勿抄**。出处 `design-platform.css:27`、`:301-303`、`:453-455`。

## 6. 反馈态

### 6.1 空态 / 错误

- 整页空态：`gap:8` / `padding:64px 0` / 标题 14·20·500、按钮再上留 8（`dsh-client-ui-plugin-market/src/client/DiscoverSection.module.css:223-241`）；居中块：`gap:8` / `margin-top:80` / 13·20 `label-tertiary` + 裸文字链接动作（`WorkspaceBrowser.module.css:549-574`）；内联一句：`padding:16px 12px` / 13 / tertiary（同文件 `:543-547`）。
- 行内错误：`margin-top:8px` / 12·18 / `state-error-primary` / `overflow-wrap:anywhere`（`WorkspaceBrowser.module.css:596-601`）；错误块：`padding:10px 12px` / `radius-md` / `color-mix(error 10%, transparent)`、无描边（`dsh-client-remote-connection/src/client/RemoteConnectionSection.module.css:228-232`）；右下浮层条：`fixed` 右下 20 / 宽 `min(440px, 100vw-40px)` / `12px 16px` / `0.5px l3` / `radius-md` / 阴影 `0 4px 20px #0002`（`dsh-client-ui-sidebar-terminal/src/client/TerminalCleanup.module.css:3-5`）。

### 6.2 加载 · 圆环 / 骨架 / 扫光

- 圆环：20×20 / `border:2px solid currentColor` + `border-top-color:transparent` / **0.8s linear**（`dsh-client-ui-attachment/src/FileCard.module.css:22-43`）；图标位小环 **1s linear**（`dsh-client-ui-settings-general/src/client/DesktopUpdateIndicator.module.css:50-52`）。
- 骨架：`radius-xs` + `bg-skeleton` + **2s `cubic-bezier(.36,0,.64,1)` infinite**，keyframes 只动 opacity `1→.6(40%)→1(80%,100%)`；行骨架 `min-height:48px`、圆点 16、主条 65%×16、副条 90%×13、条距 6（`DiscoverSection.module.css:428-455`，5 处逐字同构）。
- 扫光：`linear-gradient(100deg, transparent 15%, bg-base 35% 50%, transparent 85%)` + `translateX(-100%→100%)` **3s linear**（`dsh-timeline/src/client/timeline.css:107-108`）。渐变字**重绑 token** 不写死（`dsh-client-ui-chat/src/client/chat/ChatView.module.css:219-229`）。

```css
.spinner { width: 20px; height: 20px; border: 2px solid currentColor;
  border-top-color: transparent; border-radius: 50%; corner-shape: round;
  animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.fill { border-radius: var(--dsw-radius-xs); background: var(--dsw-alias-bg-skeleton);
  animation: dsh-skeleton-pulse 2s cubic-bezier(.36, 0, .64, 1) infinite; }
@keyframes dsh-skeleton-pulse { 0% { opacity: 1 } 40% { opacity: .6 } 80%, 100% { opacity: 1 } }
@media (prefers-reduced-motion: reduce) { .spinner, .fill { animation: none; } }
```

### 6.3 标签 / 胶囊 / 状态点

- Pill（统计）：`padding:1px 8px` / `radius-sm`（**8px，不是 999**）/ 透明底 / `label-tertiary` / 12（13−1）/ `tabular-nums` / 图标 14（`StatsPills.module.css:8-54`）。
- Tag（轨迹）：高 22 / `0 4px` / `radius-xs` / 语义双色对（User=success 字+success-tertiary 底；Tool=warn-label+warn-tertiary 底）—— `TrajectoryCell.module.css:38-89`。
- Chip（状态，全库唯一 999px）：`1px 8px` + `corner-shape:round`（`ReviewPage.module.css:525-536`）。
- 状态点：5×5 `background:currentColor` + 12 文字 gap 5（四 tone 只改 color 一处，`ToolDetails.module.css:155-176`）；最小态 4×4 红点（`ExitCodeBadge.module.css:3-15`）；独立点 6×6（`stats.module.css:546-553`）。

```css
.pill { display: inline-flex; align-items: center; gap: 6px; box-sizing: border-box;
  max-width: 100%; padding: 1px 8px; border: none; border-radius: var(--dsw-radius-sm);
  background: transparent; color: var(--dsw-alias-label-tertiary); font: inherit;
  font-variant-numeric: tabular-nums; white-space: nowrap; }
.badge::before { content: ''; width: 5px; height: 5px; border-radius: 50%; corner-shape: round;
  background: currentColor; }   /* .badge 为 inline-flex gap 5px，色即点色 */
.chip { display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px;
  border-radius: 999px; corner-shape: round; background: var(--dsw-alias-card-fill);
  color: var(--dsw-alias-label-secondary); font-size: 12px; }
```

### 6.4 危险操作确认（三形态并存，文案不可证）

- ① 行内二次确认（不弹窗）：24×24 图标钮 → 高 20 / `0 6px` / `radius-sm` / `color-mix(error 12%, transparent)` 红胶囊，标签 11·18（`dsh-client-ui-jobs/src/client/JobsSection.module.css:188-233`）。
- ② 独立确认框：宽 `min(440px,100%)` / 正文 14·22 次级 / 段距 12 / 内容区 `overflow-y:auto` + `overscroll-behavior:contain` / 长对象 3 行 clamp（`dsh-client-ui-agent-team/src/client/TeamDisableConfirmation.module.css:3-32`）。
- ③ 主按钮就地重绑成 error，不新增类名（`PluginManagerPage.module.css:1413-1416`）。

```css
.stopArmed { display: inline-flex; align-items: center; gap: 4px; height: 20px;
  padding: 0 6px; border-radius: var(--dsw-radius-sm);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent);
  color: var(--dsw-alias-state-error-primary); font-size: 11px; line-height: 18px; }
.dangerPrimary { --dsw-alias-button-primary-fill: var(--dsw-alias-state-error-primary);
  --dsw-alias-button-primary-hover: var(--dsw-alias-state-error-primary); }
```

## 7. 页面骨架

### 7.1 内容列与内边距

- 关键度量：`--page-inset: clamp(24px, 4vw, 48px)`（≤767px → 20px）；直接子项 `width:100%; max-width:960px`；滚动体 `padding: 0 inset 48px`、`gap:32px`、`overflow-y:auto`；顶部 28 归页头。出处 `PluginManagerPage.module.css:11-87`；等价 `TaskManagerPage.module.css:40-56`。

```css
.page { --page-inset: clamp(24px, 4vw, 48px); --page-top-inset: 28px;
  display: flex; flex-direction: column; align-items: center; box-sizing: border-box;
  height: 100%; padding: 0 var(--page-inset); color: var(--dsw-alias-label-primary); }
@media (max-width: 767px) { .page { --page-inset: 20px; } }
.page > * { flex: none; width: 100%; max-width: 960px; }
.pageBody { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center;
  gap: 32px; padding: 0 var(--page-inset) 48px; overflow-y: auto; }
```

### 7.2 页头

- 关键度量：`flex wrap` + `space-between` + `gap:16` + `padding-top:28`；标题 20·28·500；副标题 `margin:4px 0 0` 13·20 次级；工具区右对齐 `gap: 8px 16px`；页头按钮 32 / `0 12px` / `radius-md` / 13·20；页头下分隔线 `border-bottom:0.5px l3`（紧凑态）。出处 `PluginManagerPage.module.css:164-225`、`TaskManagerPage.module.css:101-107`。

### 7.3 页脚动作条与双栏

- 页脚动作条**不是 sticky**：`flex-shrink:0` + `padding:20px gutter` + `border-top:0.5px l4`，位于滚动区之下；按钮 32 / 13 —— `TaskManagerPage.module.css:1297-1312`。**全库唯一 sticky footer 是对话输入座**（`position:sticky; bottom:0` + 顶部 36px 渐变遮罩，`ConversationRoot.module.css:598-633`）；设置/插件/任务页都没有吸底动作条。
- 双栏详情：详情列 `flex: 0 0 47%`（轨迹 `clamp(320px, 38%, 440px)`）+ `border-left:0.5px l4`；详情顶条 44 / `0 gutter` / `border-bottom:0.5px l3`；滚动区 `padding:24px gutter 28px`；gutter 24（≤1100px→20、≤400px→16）—— `TaskManagerPage.module.css:507-729`、`TrajectoryTable.module.css:890-931`。

## 8. 交互约定

### 8.1 动效

- 三档时长 + 一条主曲线：`120ms ease`（背景/边框/字色，占多数）、`100ms ease`（图标墨）、`0.3s cubic-bezier(.4,0,.2,1)`（面板位移）；chevron 旋转 120–160ms。hover 一律包 `@media (hover: hover)` 并与 `:not(:disabled)` 成对。

```css
transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
transition: opacity 100ms ease;
transition: transform var(--ds-transition-duration-slow) var(--ds-ease-in-out);
```

### 8.2 键盘焦点环

- 关键度量：宽 `--dsw-focus-ring-width: 2px`；色 `var(--dsw-focus-ring-color, state-business-primary)`；只画 `:focus-visible`；**指针模态下非可编辑控件把环设透明**（可编辑控件点击仍给环）。三种画法：`outline 2px + offset 2px`（独立按钮）/ `box-shadow: 0 0 0 2px`（描边按钮，避免与 0.5px 描边打架）/ `outline + offset -2px`（被 `overflow:hidden` 裁切的行内控件）。出处 `dsh-client-ui-theme/src/styles/focus.css:4-22`。

```css
:root { --dsw-focus-ring-width: 2px; }
:focus-visible {
  outline-color: var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-width: var(--dsw-focus-ring-width);
}
html[data-input-modality='pointer'] body :focus-visible:not(:read-write) {
  --dsw-focus-ring-color: transparent; outline-color: transparent;
}
```

### 8.3 禁用态 / 尺寸阶梯 / 圆角曲率

- 禁用只有两档：填充/文字按钮与菜单项 `.4`；图标按钮与整行 `.5`；一律 `cursor: default`；改墨色方案用 `label-dimmed`。`cursor: not-allowed` 全库仅 4 处（只读输入面、市场横幅、菜单项、轨迹工具条）。
- 尺寸阶梯：按钮 28（`0 10px` / `radius-sm` / 12·18）→ 32（圆钮）→ 36 → 38 → 40；输入 32 → 40 → 44。**命中区**（非本体）：设置行 34–36；选项行 `min-height:40px` + `8px 12px 8px 8px`；单选标签行 28；时钟项 32；紧凑/触屏档 44 —— `QuestionComposer.module.css:243-269`、`TeamModeToggle.module.css:67-79`、`dsh-client-ui-schedule/src/client/ClockPicker.module.css:23-36`。
- 字号/行高三对：`12/18`（紧凑标签）、`13/20`（chip 与行内控件）、`14/22`（按钮、正文、对话框正文）；页标题 20/28、分区标题 16/24。
- 圆角曲率（DSH 特有）：所有圆角面在支持 `corner-shape` 的引擎上走 **superellipse(1.5)**（介于圆弧与 squircle），全圆形状（50% / 999px）必须显式 `corner-shape: round` 才不被压方 —— `dsh-client-ui-theme/src/styles/corner-shape.css:18-27`。

## 9. 缺口与反面清单

1. **primitives 本体 CSS 缺失**：Button 基础几何 / Switch 轨道-滑块 / Input / Modal / Menu / Toast / Tag / Pill 都不可见；本文只给消费方配方，标 ⚠ 处禁止补数字。
2. **侧栏展开宽**：内联注入，CSS 无值；收起态 56px 有据。
3. **toast 几何**：只有色 token 与层级注释，尺寸/圆角/位置不可证。
4. **按钮文案与左右顺序**：素材只有 `*.module.css`，确认方式只到「行内 / 弹窗 / 重绑主按钮」三形态。
5. **斑马纹**：全库 `nth-child(even|odd|2n)` 0 处 —— 表格只靠 hover / selected 底色，别加条纹。
6. **描边不用 1px**：全库统一 `0.5px`，更淡靠色阶。
7. **动效三曲线口径**：骨架脉冲 `2s cubic-bezier(.36,0,.64,1)` 只改 opacity；扫光 `3s linear` 只改 translateX；转圈 `0.8s`/`1s` linear 只改 rotate；全部配 `prefers-reduced-motion: reduce → none`。

## 附录：primitives 组件面（从安装包 `app.asar` 内 TSX 消费方统计）

> 素材只有 CSS，但 `app.asar` 内含各包 `src/client/*.tsx`，可只读统计出被使用的组件与属性——这是**库的 API 面**，不是几何证据。

- `Button`：`variant` = **primary / outline / ghost**，`size` = **sm**（其余档未在消费侧出现）；另有 `disabled / label / icon / expanded / haspopup / controls`。`Switch`：`checked / onChange / label / disabled / describedBy`（无尺寸属性）。
- `Input`：`value / placeholder / onChange / label / spellCheck / type / disabled / icon / autoComplete / size / invalid`。`Checkbox`：`checked / onChange / label / disabled`。
- `Modal`：`open / onClose / title / description / closeLabel / footer / variant / tone / backdropBlur`。`Menu` / `MenuSurface` / `MenuItemButton` / `MenuGroup`：`open / onClose / anchor / align / items / selectedId / haspopup / expanded`。
- `Toast`：`text / tone / size / icon / onDone`；`Tag`：`tone`；`Pill`：`active / pressed`；`StateDot`：`state / size / appearance`。`Tooltip`：`label / side / delayMs / shortcutKeys / maxWidth / focusDelayMs / openOnClick / portal`。
- 其余：`SettingsForm / SettingsValueField / SettingsSecretField / SegmentedControl / DisclosureRow / RiskConfirmation / InlineEditor / ShortcutKeys / TextShimmer / MarkdownText / HoverCard`。
