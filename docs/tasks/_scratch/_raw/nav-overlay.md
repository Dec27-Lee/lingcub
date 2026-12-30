# DSH 导航 + 浮层 · 可抄 CSS 规范（只读取证）

素材根：`data/_dsh-ui/all/`（各包 `src/**/*.module.css`）；token 源：`data/_dsh-ui/all/dsh-client-ui-theme/src/styles/{design-platform,gradient-shadow-text,base}.css`。

## 0. 口径与限制（先读）

- **token 落地值**（全部实测，文件均在 `data/_dsh-ui/all/dsh-client-ui-theme/src/styles/`）：
  - 圆角：`--dsw-radius-xs 4 / sm 8 / md 12 / lg 16 / xl 20 / panel 28`（base.css:19-24）
  - 动效：`--ds-ease-in-out cubic-bezier(0.4,0,0.2,1)`、`--ds-transition-duration 0.2s`、`-fast 0.1s`、`-slow 0.3s`（base.css:15-18）
  - 面/描边：`--dsw-specific-menu: light rgba(252,253,254,0.7) / dark rgba(48,49,54,0.64)`（design-platform.css:318,469）；`--dsw-menu-backdrop-filter: blur(40px) saturate(150%)`（gradient-shadow-text.css:22）
  - 阴影：`--dsw-elevation-stroke = 0 0 0 0.5px var(--dsw-elevation-stroke-color)`；`--dsw-elevation-prominent = stroke, 0 3px 8px rgba(0,0,0,0.04), 0 0 20px rgba(0,0,0,0.05)`；`--dsw-elevation-panel = stroke, 0 3px 8px 0.03, 0 0 16px 0.02`（gradient-shadow-text.css:35-42）
  - 遮罩：`--dsw-alias-bg-mask-1 light rgba(0,0,0,0.24) / dark rgba(0,0,0,0.5)`；`--dsw-mask-blur: none`（design-platform.css:186,338；gradient-shadow-text.css:21）
  - 交互填充：`--dsw-alias-interactive-bg-hover light rgba(38,49,72,0.06) / dark rgba(255,255,255,0.08)`；危险 `rgba(236,19,19,0.05)` / `rgba(242,90,90,0.15)`（design-platform.css:244,242,396,394）
  - 菜单面描边重绑 `--dsw-alias-border-l1 light rgba(0,0,0,0.04) / dark rgba(255,255,255,0.06)`（design-platform.css:197,349）
- **已知缺口（不要编造）**：`@deepseek-ai/dsh-client-ui-primitives`（Modal/Menu/Toast/Tooltip）未随包分发。侧栏**展开列宽由组件内联写入**（`data/_dsh-ui/all/dsh-client-ui-sidebar/src/client/SidebarRoot.module.css:5-6` 注释 “inline width set by the component”），导出 CSS 内无该数值 → 展开宽度**未取证**；收起态 56px 有注释与算术支撑（见 §1）。toast 只有 token 色，几何**未取证**。
- 层级阶梯（实测出处见各节）：frame overlay 20 / fullscreen 右栏 40 / 浮动面板 60 / 抽屉遮罩 70 / 抽屉本体 71 / 列内菜单 100 / 设置浮层 1000 / 平台整屏 1001 / 锚定弹层 1100。

## 侧栏列 · 收起态（rail）

- 用途：窄窗/折叠后的图标导航列，36px 控件居中，12px 竖向节奏。
- 关键度量：列宽 **56px**（36 控件 + 2×10 侧内边距，注释直给 `figma rail spec`）/ 内边距 `18px 10px 6px` / 行间距 12px / 底栏居中。
- 出处：`data/_dsh-ui/all/dsh-client-ui-sidebar/src/client/SidebarRoot.module.css:40-45`（56px 注释与 padding）、`:811-829`（`.collapsed .panelRow` 36×36、`gap:12px`）、`:864-873`。

```css
.sidebar-collapsed{
  --rail:56px;
  width:var(--rail);                 /* 36 + 2×10 */
  padding:18px 10px 6px;
  display:flex; flex-direction:column;
}
.sidebar-collapsed .row{width:36px;height:36px;border-radius:var(--dsw-radius-md);}
.sidebar-collapsed .list{gap:12px;margin-bottom:12px;}
```

## 侧栏列 · 展开态

- 用途：一级导航 + 项目/会话树。
- 关键度量：内边距 `6px 8px`（`--dsh-sidebar-inline-padding:8px`）/ 字号 14 / 行内边距 `--dsh-sidebar-row-padding:12px`、`--dsh-sidebar-label-gap:6px`、`--dsh-sidebar-paint-inset:3px`（行底色用 3px 透明内框把背景缩进一侧）/ 行间 2px、分组间 4px / 展开列宽：**未取证**（内联注入）。
- 出处：`data/_dsh-ui/all/dsh-client-ui-sidebar/src/client/SidebarRoot.module.css:11-28`、`:648-669`、`:739-747`；`data/_dsh-ui/all/dsh-client-ui-workspace/src/client/rows/WorkspaceBrowser.module.css:469-471`、`:398-402`。

```css
.sidebar{
  --pad-inline:8px; --row-pad:12px; --label-gap:6px; --paint-inset:3px;
  width:264px;                        /* 展开列宽待实测，勿当证据 */
  display:flex; flex-direction:column; padding:6px var(--pad-inline);
  background:var(--dsw-specific-sidebar-fill); color:var(--dsw-alias-label-primary);
  font-size:14px;
}
.sidebar .list{display:flex;flex-direction:column;gap:2px;margin-bottom:8px;}
.sidebar .group + .group{margin-top:4px;}
```

## 导航项 · 默认 / 悬停 / 选中

- 用途：项目、会话、面板条目共用一套行几何。
- 关键度量：高 **32px** / 圆角 **12px**（`radius-md`）/ 行内边距 `padding-inline-start: 12-3=9px + 缩进`，尾 8px / 图标槽 16×20 / 文字 14·22 / 悬停与选中**同一个填充** `--dsw-alias-interactive-bg-hover`，无左侧指示条（全库 `sidebar-nav-item-active` 只出现在设置页导航与一个 badge，非左侧条）/ 按下 `interactive-bg-active`。
- 出处：`data/_dsh-ui/all/dsh-client-ui-workspace/src/client/rows/Rows.module.css:3-28`、`:114-142`；面板行同几何：`data/_dsh-ui/all/dsh-client-ui-sidebar/src/client/SidebarRoot.module.css:751-775`；侧栏条目菜单按钮 22×22：`data/_dsh-ui/all/dsh-client-ui-entry-customization/src/client/EntryMenu.module.css:16-17`。

```css
.nav-row{
  display:flex; align-items:center; gap:6px; height:32px; box-sizing:border-box;
  padding:0 8px 0 calc(12px - 3px + var(--indent,0px));
  border-inline:3px solid transparent; background-clip:padding-box;
  border-radius:var(--dsw-radius-md); color:var(--dsw-alias-label-primary);
  font-size:14px; line-height:22px; cursor:pointer;
}
@media (hover:hover){ .nav-row:hover{background-color:var(--dsw-alias-interactive-bg-hover);} }
.nav-row.selected{background-color:var(--dsw-alias-interactive-bg-hover);}
.nav-row:active{background:var(--dsw-alias-interactive-bg-active);}
.nav-row .glyph{flex:none;width:16px;height:20px;color:var(--dsw-alias-label-tertiary);}
```

## 导航项 · 设置页左栏（40px 档）

- 用途：设置浮层内的一级分节导航（唯一使用「选中填充 token」的导航）。
- 关键度量：高 **40px** / 圆角 12 / 内边距 `9px 16px 9px 12px` / gap 8 / 14·22 400 / 列 `212px`、列间 gap 4 / 选中 `--dsw-specific-sidebar-nav-item-active`（light `bluish-100` ≈ #EBEEF2，dark `bluish-750`）。
- 出处：`data/_dsh-ui/all/dsh-client-ui-settings-general/src/client/SettingsRoot.module.css:173-202`、`:164-171`、`:111-116`；token：`data/_dsh-ui/all/dsh-client-ui-theme/src/styles/design-platform.css:323-324,474-475`。

```css
.nav-cell{
  display:flex; align-items:center; gap:8px; height:40px; box-sizing:border-box;
  padding:9px 16px 9px 12px; border:0; border-radius:var(--dsw-radius-md);
  background:transparent; font:inherit; font-size:14px; line-height:22px; text-align:left;
}
@media (hover:hover){ .nav-cell:hover{background-color:var(--dsw-alias-interactive-bg-hover);} }
.nav-cell.active{background:var(--dsw-specific-sidebar-nav-item-active);}
.nav-list{display:flex;flex-direction:column;gap:4px;}
```

## 分组标题 / 分区头

- 用途：侧栏一级分区标题行（含内联搜索与尾部按钮），及右侧面板的分节标题。
- 关键度量：侧栏分区头高 **36px**（`--workspace-toolbar-height`）、圆角 12、左内边距 12、字色 `label-tertiary`、行高 20、自适应收缩 `max-width:45%`；面板分节头 `min-height:24px`、内边距 `0 6px`、标题 12/500 `label-secondary`、前一分节 `padding-top:8px + 0.5px border-l2`。
- 出处：`data/_dsh-ui/all/dsh-client-ui-workspace/src/client/rows/WorkspaceBrowser.module.css:66-112`；`data/_dsh-ui/all/dsh-client-ui-session-panel/src/client/SessionPanel.module.css:192-238`。

```css
.section-head{
  display:flex; align-items:center; justify-content:flex-end; gap:4px;
  height:36px; padding-left:12px; border-radius:var(--dsw-radius-md);
  color:var(--dsw-alias-label-tertiary); font-size:12px; line-height:20px;
}
.section-head .label{max-width:45%;overflow:hidden;white-space:nowrap;}
.panel-section-head{display:flex;align-items:center;gap:8px;min-height:24px;padding:0 6px;}
.panel-section-head .title{font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary);}
```

## 折叠 / 展开按钮

- 用途：侧栏开合；收起态显示品牌标，悬停切回面板图标。
- 关键度量：展开态 **28×28**、圆角 **8px**（`radius-sm`）；收起态 **36×36**、圆角 **12px**；聚焦环 `outline-offset:-2px`（自身溢出裁剪，环画在内侧）；悬停 `interactive-bg-hover`；顶部条 `52px`、右内边距 12。
- 出处：`data/_dsh-ui/all/dsh-client-ui-sidebar/src/client/SidebarRoot.module.css:353-387`、`:203-215`、`:392-416`。

```css
.icon-btn{
  display:inline-flex;align-items:center;justify-content:center;flex:none;
  width:28px;height:28px;padding:0;border:0;border-radius:var(--dsw-radius-sm);
  background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;
}
@media (hover:hover){ .icon-btn:hover{background-color:var(--dsw-alias-interactive-bg-hover);} }
.icon-btn:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);outline-offset:-2px;}
.sidebar-collapsed .icon-btn{width:36px;height:36px;border-radius:var(--dsw-radius-md);}
```

## 对话框 · 设置面板（大卡）

- 用途：DSH 里最大的模态卡，几何最完整可抄；小对话框（§下一节）是它的缩放。
- 关键度量：**824×800**（高 `min(800px, 100vh - 2×max(24px, overlay-top))`）/ `max-width: calc(100vw - 48px)` / 圆角 **28px**（`radius-panel`）/ 背景 `bg-layer-2` / 阴影 `elevation-prominent` / 栅格 `212px | 1fr`，行 `auto | 1fr`，区域 `title header / nav options` / 左栏内边距 `10px 12px 0`，标题 `22px 12px 8px 24px` 16·24·500，头行 **54px**（`20px 14px 8px 10px`）/ 遮罩 `bg-mask-1` + `backdrop-filter: var(--dsw-mask-blur)`（=none，纯色压暗），顶边让开窗口 chrome；层级 1000。
- 出处：`data/_dsh-ui/all/dsh-client-ui-settings-general/src/client/SettingsRoot.module.css:81-98`、`:111-134`、`:142-162`、`:217-227`。

```css
.modal-layer{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;}
.modal-mask{position:absolute;inset:var(--chrome-top,0px) 0 0;background:var(--dsw-alias-bg-mask-1);
  backdrop-filter:var(--dsw-mask-blur);}
.modal-card{
  position:relative;z-index:1;display:grid;grid-template-columns:212px minmax(0,1fr);
  grid-template-rows:auto minmax(0,1fr);grid-template-areas:'title header' 'nav options';
  width:824px;height:min(800px,calc(100vh - 2*max(24px,var(--overlay-top,24px))));
  max-width:calc(100vw - 48px);border-radius:var(--dsw-radius-panel);overflow:hidden;
  background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent);
}
.modal-card .header{grid-area:header;display:flex;justify-content:space-between;gap:8px;
  height:54px;padding:20px 14px 8px 10px;box-sizing:border-box;}
```

## 对话框 · 小卡（488 / 520 / 600 / 640 四档）

- 用途：确认/引导/分享类对话框；只覆盖宽度与内边距，容器几何继承 Modal。
- 关键度量：宽 `min(488px,100%)` 反馈卡（gap 24，圆角 28）/ `min(520px,100%)` 分享卡 / `min(600px,100%)` onboarding（padding 28）/ `min(640px,100%)` 引导卡（高 `min(600px,100%)`，头 `24px 24px 20px 28px`）/ 头 `22px 24px 12px`，正文 `0 24px`，底栏 `0 24px` 右对齐 gap 8；主/次按钮高 **36px**、`min-width:72px`、圆角 12；反馈卡提交钮高 **44px**、圆角 16；Modal 根自带视口内边距，卡内不再算第二次视口。
- 出处：`data/_dsh-ui/all/dsh-client-ui-message-feedback/src/client/FeedbackDialog.module.css:2-8`、`:93-99`；`data/_dsh-ui/all/dsh-experimental-liveshare/src/client/ShareDialog.module.css:3-8`；`data/_dsh-ui/all/dsh-client-ui-settings-models/src/client/OnboardingModal.module.css:3-16`；`data/_dsh-ui/all/dsh-client-ui-agent-preset/src/client/PresetGuideDialog.module.css:3-67`；`data/_dsh-ui/all/dsh-client-ui-settings-account/src/client/SignInDialog.module.css:3-15`。

```css
.dialog{width:min(488px,100%);border-radius:var(--dsw-radius-panel);gap:24px;}
.dialog .header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:22px 24px 12px;}
.dialog .header .title{margin:0;font-size:16px;line-height:24px;font-weight:500;}
.dialog .body{padding:0 24px;font-size:14px;line-height:22px;}
.dialog .actions{display:flex;justify-content:flex-end;align-items:center;gap:8px;padding:0 24px;}
.dialog .actions button{box-sizing:border-box;min-width:72px;height:36px;border-radius:var(--dsw-radius-md);
  font-size:14px;line-height:22px;}
```

## 抽屉 · 侧栏抽屉态

- 用途：窄屏/Web 下侧栏改为覆盖式抽屉（`data-sidebar-drawer`），滑入滑出 + 遮罩。
- 关键度量：抽屉列 `position:absolute; inset:0 auto 0 0; z-index:71`，位移 `translateX(0 / -100%)`，`0.3s cubic-bezier(0.4,0,0.2,1)`，隐藏时 `visibility` 延迟同长；遮罩 `z-index:70`、`inset: chrome-top 0 0`、`bg-mask-1` + `var(--dsw-mask-blur)`，`opacity 0→1` 同曲线；抽屉打开时主区顶部让位 `pad-top: max(0, 48px - top-clearance)`；开合器落位 `top:11px; left:12px`。
- 出处：`data/_dsh-ui/all/dsh-client-ui-layout/src/client/AppFrame.module.css:273-330`、`:311-325`。

```css
.frame[data-sidebar-drawer] .sidebar-col{
  position:absolute;inset:0 auto 0 0;z-index:71;border-right:none;
  transform:translateX(0);visibility:visible;
  transition:transform var(--ds-transition-duration-slow) var(--ds-ease-in-out);
}
.frame[data-sidebar-drawer][data-sidebar-collapsed] .sidebar-col{
  transform:translateX(-100%);visibility:hidden;
  transition:transform var(--ds-transition-duration-slow) var(--ds-ease-in-out),
             visibility 0s linear var(--ds-transition-duration-slow);
}
.drawer-mask{position:absolute;inset:var(--chrome-top,0px) 0 0;z-index:70;
  background:var(--dsw-alias-bg-mask-1);backdrop-filter:var(--dsw-mask-blur);
  opacity:0;pointer-events:none;transition:opacity var(--ds-transition-duration-slow) var(--ds-ease-in-out);}
.drawer-open .drawer-mask{opacity:1;pointer-events:auto;}
```

## 下拉菜单 · 容器（毛玻璃卡）

- 用途：所有下拉/弹出菜单的外壳；DSH 在 `TaskMenu.module.css` 里**原样抄了 primitives 的 Menu 卡**，是唯一可抄的完整容器配方。
- 关键度量：内边距 **4px** / 圆角 **16px**（`radius-lg`）/ 面 `--dsw-specific-menu`（light `rgba(252,253,254,0.7)`，dark `rgba(48,49,54,0.64)`）+ `backdrop-filter: blur(40px) saturate(150%)` / 描边写在阴影里 `border:0` + `--dsw-elevation-stroke-color: border-l1` + `elevation-prominent` / 宽 `min-width: min(144px, 100vw-24px)`、`max-width: min(360px, 100vw-24px)` / 与触发点 4px 间距、列内 `z-index:100`、portal 到视口 `1100`。
- 出处：`data/_dsh-ui/all/dsh-client-ui-schedule/src/client/TaskMenu.module.css:3-38`、`:41-55`；同配方：`data/_dsh-ui/all/dsh-client-ui-chat/src/client/chat/stat-dialog.module.css:5-26`、`data/_dsh-ui/all/dsh-client-ui-input-trigger/src/client/MenuView.module.css:2-30`；token：`design-platform.css:318,469`、`gradient-shadow-text.css:19-42`。

```css
.menu{
  box-sizing:border-box;padding:4px;display:flex;flex-direction:column;
  border:0;border-radius:var(--dsw-radius-lg);
  background:var(--dsw-specific-menu);backdrop-filter:var(--dsw-menu-backdrop-filter);
  --dsw-elevation-stroke-color:var(--dsw-alias-border-l1);
  box-shadow:var(--dsw-elevation-prominent);
  min-width:min(144px,calc(100vw - 24px));max-width:min(360px,calc(100vw - 24px));
  position:absolute;top:calc(100% + 4px);left:0;z-index:100;
}
```

## 下拉菜单 · 菜单项 / 分组标题 / 分隔线 / 危险项

- 用途：菜单内行、分组头、分隔线、破坏性动作。
- 关键度量：行 `min-height 34px`、内边距 `6px 8px`、圆角 **12px**、字号 13·20、gap 6、图标 14×14 / 悬停与键盘高亮**同一填充** `interactive-bg-hover`（键盘态只换填充、不出环）/ 选中不改底色，用尾部勾（14px）表示 / 危险项字色 `state-error-primary`，悬停 `interactive-bg-hover-danger` / 分组标题 `6px 8px`、11·15、`label-tertiary`，非首组 `margin-top:3px` / 分隔线 `height:0.5px; margin:3px 2px; background:border-l2`，连续两条只留一条 / 账号菜单例外：行高 40、内边距 `8px 10px`、14·22。
- 出处：`data/_dsh-ui/all/dsh-client-ui-schedule/src/client/TaskMenu.module.css:97-208`；`data/_dsh-ui/all/dsh-client-ui-input-trigger/src/client/MenuView.module.css:52-87`；`data/_dsh-ui/all/dsh-client-ui-settings-account/src/client/AccountMenu.module.css:18-31`。

```css
.menu .item{
  display:flex;align-items:center;gap:6px;width:100%;min-height:34px;
  padding:6px 8px;border:none;border-radius:var(--dsw-radius-md);background:transparent;
  font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary);text-align:left;cursor:pointer;
}
@media (hover:hover){ .menu .item:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);} }
.menu .item:focus-visible{background:var(--dsw-alias-interactive-bg-hover);outline:none;}
.menu .item:disabled{opacity:.4;cursor:not-allowed;}
.menu .item .icon{flex:none;width:14px;height:14px;color:var(--dsw-alias-label-tertiary);}
.menu .label{padding:6px 8px;font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary);}
.menu .separator{height:.5px;margin:3px 2px;background:var(--dsw-alias-border-l2);}
.menu .danger{color:var(--dsw-alias-state-error-primary);}
@media (hover:hover){ .menu .danger:hover{background:var(--dsw-alias-interactive-bg-hover-danger);} }
```

## 提示条 toast

- 用途：轻提示。**几何未取证**：Toast 属 `dsh-client-ui-primitives`，CSS 未随包分发；全库 grep 只命中 token 与「toast 在菜单/遮罩之上」的层级注释。
- 关键度量：色 `--dsw-alias-toast-bg` = light `bluish-800` / dark `bluish-750`（深色底）/ 文字 `toast-label` = `bluish-00` / 动作色 `toast-action` = `deepseek-400`（注释：为深底可读性从平台 `rgb(103,158,254)` 提亮）；层级高于菜单与遮罩（注释 “mask (70), below menus and toasts”）；尺寸/圆角/内边距/字号/位置**无证据，勿抄**。
- 出处：`data/_dsh-ui/all/dsh-client-ui-theme/src/styles/design-platform.css:27,301-303,453-455`；`data/_dsh-ui/all/dsh-client-ui-subagent/src/client/sidebar-chat/SessionDropZone.module.css:9`。

```css
.toast{
  /* 仅色值有据；以下几何为占位，未取证，不要当规范抄 */
  color:var(--dsw-alias-toast-label);background:var(--dsw-alias-toast-bg);
  border-radius:var(--dsw-radius-md);           /* 推测 */
}
.toast .action{color:var(--dsw-alias-toast-action);}
```

## 附：取消动效的统一写法

- 用途：所有上述浮层动效在系统「减少动态效果」下停摆（保留布局、去掉过渡与动画）。
- 关键度量：`@media (prefers-reduced-motion: reduce)` 内把 `transition/animation` 置 `none`；侧栏折叠的 `--dsh-scrollbar-thumb` 延迟保留、只把时长归零（延迟不是运动）。
- 出处：`data/_dsh-ui/all/dsh-client-ui-sidebar/src/client/SidebarRoot.module.css:875-891`；`data/_dsh-ui/all/dsh-client-ui-layout/src/client/AppFrame.module.css:348-354`。

```css
@media (prefers-reduced-motion: reduce){
  .frame[data-animating], .drawer-mask, .sidebar-col, .menu, .toast,
  .icon-btn, .nav-row { transition:none; animation:none; }
}
```
