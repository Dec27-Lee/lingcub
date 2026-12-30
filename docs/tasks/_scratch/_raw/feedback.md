# DSH UI 反馈态取证：空态 / 加载 / 错误 / 标签胶囊 / 危险确认

> 取证范围：`data/_dsh-ui/all/` 下 226 个 CSS Module + `data/_dsh-ui/theme/src/styles/`。
> **限制**：通用组件库 `@deepseek-ai/dsh-client-ui-primitives`（Tag / Pill / StateDot / Toast）CSS 未随包分发，本文所有条目均来自**消费方 CSS Module 自写配方**，不代其形态。
> **限制**：仓库只分发了 `*.module.css`，无 TSX。因此「按钮文案与左右顺序」无法取证；与文案相关的结论只到「哪种形态出现」为止（见 §5 末尾）。

## 0. 底座 token（本文所有条目引用）

- 用途：圆角阶、错误色、骨架色、动效曲线的唯一来源。
- 关键度量：radius xs 4 / sm 8 / md 12 / lg 16 / xl 20 / panel 28；`--dsw-alias-bg-skeleton` 亮 `rgba(0,0,0,0.04)` 暗 `rgba(255,255,255,0.08)`；`--dsw-alias-state-error-primary` 亮 `--dsw-static-red-600`、暗 `--dsw-static-red-400`；`--dsw-alias-interactive-bg-hover-danger` 亮 `rgba(236,19,19,0.05)`、暗 `rgba(242,90,90,0.15)`；缓动 `cubic-bezier(0.36,0,0.64,1)` 为骨架脉冲专用、`cubic-bezier(0.4,0,0.2,1)` 为通用。
- 出处：`data/_dsh-ui/theme/src/styles/base.css:19-24`、`data/_dsh-ui/all/dsh-client-ui-theme/src/styles/design-platform.css:194`、`:346`、`:242`、`:394`、`:290`、`:442`

```css
:root{
  --dsw-radius-xs:4px; --dsw-radius-sm:8px; --dsw-radius-md:12px; --dsw-radius-lg:16px;
  --dsw-radius-xl:20px; --dsw-radius-panel:28px;
  --dsw-alias-bg-skeleton:rgba(0,0,0,0.04);          /* 暗: rgba(255,255,255,0.08) */
  --dsw-alias-state-error-primary:var(--dsw-static-red-600);
  --dsw-alias-interactive-bg-hover-danger:rgba(236,19,19,0.05);
}
```

## 1.1 空态 · 侧栏居中块（图标 + 文案 + 链接动作）

- 用途：列表/搜索结果为空，居中说明并给一个「去创建」文字动作。
- 关键度量：列向居中 gap 8px / 距顶 80px / 左右 12px / 字号 13px / 行高 20px / 文字 `label-tertiary` / 图标 `label-caption` 且下留 4px / 动作是裸文字链接 `--dsw-alias-link`、13/20。
- 出处：`data/_dsh-ui/all/dsh-client-ui-workspace/src/client/rows/WorkspaceBrowser.module.css:549-574`

```css
.emptyState{display:flex;flex-direction:column;align-items:center;gap:8px;
  margin-top:80px;padding:0 12px;color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:20px}
.emptyState>svg{margin-bottom:4px;color:var(--dsw-alias-label-caption)}
.emptyAction{padding:0;border:none;background:none;cursor:pointer;
  font-size:13px;line-height:20px;color:var(--dsw-alias-link)}
```

## 1.2 空态 · 内联一句（无图标）

- 用途：局部列表为空，只占一行，不撑高度。
- 关键度量：padding 16px 12px / 13px / `label-tertiary`（对比：统计页空态 `24px 0`、`label-secondary`；forge 空态 `12px 8px`、`label-secondary`）。
- 出处：`data/_dsh-ui/all/dsh-client-ui-workspace/src/client/rows/WorkspaceBrowser.module.css:543-547`；对照 `data/_dsh-ui/all/dsh-experimental-client-ui-stats/src/client/stats.module.css:34-37`、`data/_dsh-ui/all/dsh-experimental-client-ui-forge/src/client/ChangedFiles.module.css:19`

```css
.empty{padding:16px 12px;color:var(--dsw-alias-label-tertiary);font-size:13px}
/* 空态两级口径：整页空态给 label-secondary，局部内联空态给 label-tertiary */
.empty--page{padding:24px 0;color:var(--dsw-alias-label-secondary)}
```

## 1.3 空态 · 大留白（图标 + 标题 + 按钮）

- 用途：整页无内容（插件市场无结果）。
- 关键度量：列向居中 gap 8px / 上下 64px / 居中文字 / 标题 14px 500 行高 20px 且上留 8px / 按钮再上留 8px。
- 出处：`data/_dsh-ui/all/dsh-client-ui-plugin-market/src/client/DiscoverSection.module.css:223-241`

```css
.empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:64px 0;text-align:center}
.emptyTitle{margin:8px 0 0;font-size:14px;line-height:20px;font-weight:500}
.empty>button{margin-top:8px}
```

## 1.4 空态 · 终端/预览面板（撑满容器）

- 用途：容器本身有高度，空态需撑满并居中；说明文字限宽。
- 关键度量：`flex:1` + 列向居中 / gap 16px / padding 24px / 居中 / 说明 `max-width:28ch`、`line-height:1.6`、`overflow-wrap:anywhere`。
- 出处：`data/_dsh-ui/all/dsh-client-ui-sidebar-terminal/src/client/terminal.module.css:9-10`；对照 `data/_dsh-ui/all/dsh-client-ui-sidebar-documentpreview/src/client/LoadingIndicator.module.css:2-19`（gap 12px / padding 24px / 14px / `label-secondary` / 居中）

```css
.empty{display:flex;flex:1;flex-direction:column;align-items:center;justify-content:center;
  gap:16px;min-height:0;padding:24px;overflow:auto;text-align:center}
.emptyMessage{max-width:28ch;margin:0;line-height:1.6;overflow-wrap:anywhere}
```

## 2.1 Spinner · 20px 圆环（附件卡）

- 用途：单文件上传/读取中的转圈。
- 关键度量：20×20 / `border:2px solid currentColor` + `border-top-color:transparent` / 圆 / **0.8s linear infinite** / 容器 28×28 居中 / 失败态边框转 `state-error-primary`。
- 出处：`data/_dsh-ui/all/dsh-client-ui-attachment/src/FileCard.module.css:22-43`、`:18-20`

```css
.spinner{width:20px;height:20px;border:2px solid currentColor;border-top-color:transparent;
  border-radius:50%;corner-shape:round;animation:file-card-spin .8s linear infinite}
@keyframes file-card-spin{to{transform:rotate(360deg)}}
.failed{border-color:var(--dsw-alias-state-error-primary)}
```

## 2.2 Spinner · 图标位小转圈（状态徽标内）

- 用途：按钮/徽标内的 14px 图标位转圈。
- 关键度量：**1s linear infinite**（比 20px 环慢，因为尺寸小）/ 统一 `spin → rotate(360deg)` / `prefers-reduced-motion` 下 `animation:none`（本库每个 spinner 都配这条）。
- 出处：`data/_dsh-ui/all/dsh-client-ui-settings-general/src/client/DesktopUpdateIndicator.module.css:31-36`、`:50-52`；同构 `data/_dsh-ui/all/dsh-experimental-client-ui-cot-translation/src/client/Translation.module.css:17-20`、`data/_dsh-ui/all/dsh-client-ui-settings-account/src/client/SignInDialog.module.css:17-21`

```css
.spinner{animation:spin 1s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.spinner{animation:none}}
```

## 3.1 Skeleton · 脉冲填充块（标准配方）

- 用途：任意占位块（文字条、图标、卡片头）。
- 关键度量：圆角 `radius-xs` / 底色 `--dsw-alias-bg-skeleton` / **2s `cubic-bezier(0.36,0,0.64,1)` infinite** / keyframes 只动 **opacity 1 → 0.6（40%）→ 1（80%,100%）**，不位移不换色 / reduced-motion 关掉。
- 出处：`data/_dsh-ui/all/dsh-client-ui-plugin-market/src/client/DiscoverSection.module.css:428-455`；逐字同构 `data/_dsh-ui/all/dsh-client-ui-plugin-manager/src/client/PluginManagerPage.module.css:517-553`、`data/_dsh-ui/all/dsh-experimental-client-ui-forge/src/client/ChangesLoading.module.css:17-31`、`data/_dsh-ui/all/dsh-client-ui-input-trigger/src/client/MenuView.module.css:216-223`、`data/_dsh-ui/all/dsh-client-ui-workspace/src/client/rows/WorkspaceBrowser.module.css:441-462`

```css
.fill{border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-bg-skeleton);
  animation:dsh-skeleton-pulse 2s cubic-bezier(.36,0,.64,1) infinite}
@keyframes dsh-skeleton-pulse{0%{opacity:1}40%{opacity:.6}80%,100%{opacity:1}}
@media (prefers-reduced-motion:reduce){.fill{animation:none}}
```

## 3.2 Skeleton · 行骨架（列表行几何）

- 用途：搜索结果/变更文件行加载中，骨架行必须与真实行同高。
- 关键度量：行 `min-height:48px` / padding 6px 左右 / 圆点 16px 圆 / 主条宽 65% 高 16px / 副条宽 90% 高 13px / 条间距 6px / 全部 `radius-xs` / 共用 §3.1 脉冲。
- 出处：`data/_dsh-ui/all/dsh-client-ui-workspace/src/client/rows/WorkspaceBrowser.module.css:414-462`

```css
.skeletonRow{display:flex;align-items:flex-start;gap:8px;box-sizing:border-box;
  min-height:48px;padding:6px 8px 7px}
.skeletonDot{flex:none;width:16px;height:16px;border-radius:50%;corner-shape:round}
.skeletonBars{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.skeletonBar{width:65%;height:16px;border-radius:var(--dsw-radius-xs)}
.skeletonBarWide{width:90%;height:13px}
```

## 3.3 Shimmer · 扫光条（进度条上的光带）

- 用途：进度条「正在流动」的扫光，是**唯一使用 translateX 的 shimmer**（区别于骨架的 opacity 脉冲）。
- 关键度量：伪元素绝对铺满 / `linear-gradient(100deg, transparent 15%, color-mix(bg-base 35%) 50%, transparent 85%)` / 起点 `translateX(-100%)` / **3s linear infinite** / 只动 transform。
- 出处：`data/_dsh-ui/all/dsh-timeline/src/client/timeline.css:107-108`

```css
.bar>[data-flow=true]:after{content:'';position:absolute;inset:0;
  background:linear-gradient(100deg,transparent 15%,color-mix(in srgb,var(--dsw-alias-bg-base) 35%,transparent) 50%,transparent 85%);
  transform:translateX(-100%);animation:timeline-flow 3s linear infinite}
@keyframes timeline-flow{to{transform:translateX(100%)}}
```

## 3.4 Shimmer · 渐变文字（"正在思考"文字色）

- 用途：运行中状态文字的渐变字色，靠**重绑 token** 而不是写死渐变；元素只消费 `--dsw-alias-label-shimmer`。
- 关键度量：亮色 `--dsw-alias-label-shimmer` = `neutral-1000 30% transparent`；暗色 = `neutral-00 45% transparent`；"深度思考"变体 `--dsw-alias-label-deep-diving-shimmer`；运行行在自身重绑 shimmer → deep-diving 变体并给 `label-deep-diving` 底色，字号 = 正文 −2px。
- 出处：`data/_dsh-ui/all/dsh-client-ui-theme/src/styles/design-platform.css:263`、`:415`、`:254`、`:406`；消费方 `data/_dsh-ui/all/dsh-client-ui-chat/src/client/chat/ChatView.module.css:219-229`

```css
.running{--dsw-alias-label-shimmer:var(--dsw-alias-label-deep-diving-shimmer);
  color:var(--dsw-alias-label-deep-diving);
  font-size:calc(var(--dsh-content-font-size,14px) - 2px);
  line-height:calc(22px + var(--dsh-content-font-delta,0px))}
```

## 4.1 错误 · 行内字段错误（纯文字）

- 用途：输入框下/行尾的一行错误。
- 关键度量：上留 8px / 12px / 行高 18px / `state-error-primary` / `overflow-wrap:anywhere`（长串错误必换行，不省略）。
- 出处：`data/_dsh-ui/all/dsh-client-ui-workspace/src/client/rows/WorkspaceBrowser.module.css:596-601`；同构 `data/_dsh-ui/all/dsh-experimental-client-ui-forge/src/client/SubmitReview.module.css:16`、`data/_dsh-ui/all/dsh-experimental-client-ui-forge/src/client/ReviewComposer.module.css:16`

```css
.inlineError{margin-top:8px;font-size:12px;line-height:18px;
  color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}
```

## 4.2 错误 · 错误块 / alert 条（浅红底，无描边）

- 用途：整块操作失败说明（连接失败、加载失败），块级承载多行。
- 关键度量：padding 10px 12px / 圆角 `radius-md` / 底色 `color-mix(state-error-primary 10%, transparent)` / **无 border、无图标必选**；终端面板同类错误块 padding 10px 12px 但用 `bg-l2` 中性底。
- 出处：`data/_dsh-ui/all/dsh-client-remote-connection/src/client/RemoteConnectionSection.module.css:228-232`；对照 `data/_dsh-ui/all/dsh-client-ui-sidebar-terminal/src/client/terminal.module.css:8`、`data/_dsh-ui/all/dsh-client-ui-plugin-manager/src/client/PluginManagerPage.module.css:1956-1959`

```css
.errorBlock{padding:10px 12px;border-radius:var(--dsw-radius-md);
  background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent)}
/* 中性承载（错误文本由内部节点着色） */
.errorNeutral{margin:0;padding:10px 12px;overflow-wrap:anywhere;
  color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-l2)}
```

## 4.3 错误 · 右下浮层提示条（带动作按钮）

- 用途：需要用户回应的通知（清理终端等），不是自动消失的 toast。
- 关键度量：`position:fixed` right 20px bottom 20px / 栈 gap 8px / 宽 `min(440px, 100vw - 40px)` / 条内 padding 12px 16px / `0.5px solid border-l3` / `radius-md` / 底 `bg-l1` / 阴影 `0 4px 20px #0002` / 13px / 动作按钮 `4px 8px` + `0.5px border-l3` + `radius-sm` 透明底。
- 出处：`data/_dsh-ui/all/dsh-client-ui-sidebar-terminal/src/client/TerminalCleanup.module.css:3-5`

```css
.stack{position:fixed;right:20px;bottom:20px;display:grid;gap:8px;
  max-width:min(440px,calc(100vw - 40px));pointer-events:auto}
.notice{display:flex;align-items:center;gap:12px;padding:12px 16px;
  border:.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md);
  color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-l1);
  box-shadow:0 4px 20px #0002;font-size:13px;overflow-wrap:anywhere}
```

## 5.1 Badge · 状态点 + 文字（data-tone 四色）

- 用途：工具调用结果状态（info/success/warning/error），点与文字同色。
- 关键度量：`inline-flex` gap 5px / **点 5×5 圆、`background: currentColor`（由 tone 改 color 一处即可）** / 文字 12px / 默认 `label-caption` / 四种 tone 分别映射 business/success/warn/error 的 `state-*-primary`。
- 出处：`data/_dsh-ui/all/dsh-client-ui-tool/src/client/tool/components/ToolDetails.module.css:155-176`

```css
.badge{flex:none;display:inline-flex;align-items:center;gap:5px;
  color:var(--dsw-alias-label-caption);font-size:12px}
.badge::before{content:'';width:5px;height:5px;border-radius:50%;
  corner-shape:round;background:currentColor}
.badge[data-tone='info']{color:var(--dsw-alias-state-business-primary)}
.badge[data-tone='success']{color:var(--dsw-alias-state-success-primary)}
.badge[data-tone='warning']{color:var(--dsw-alias-state-warn-primary)}
.badge[data-tone='error']{color:var(--dsw-alias-state-error-primary)}
```

## 5.2 Badge · 退出码错误点（最小形态）

- 用途：命令行非零退出，只在标题右侧加一个 4px 红点，不写文字。
- 关键度量：点 **4×4 圆** / `state-error-primary` / 左距 8px / 与文字 gap 5px。
- 出处：`data/_dsh-ui/all/dsh-client-ui-tool/src/client/tool/components/ExitCodeBadge.module.css:3-15`

```css
.badge{flex:none;margin-left:8px;gap:5px}
.dot{flex:none;width:4px;height:4px;border-radius:50%;
  corner-shape:round;background:var(--dsw-alias-state-error-primary)}
```

## 6.1 Pill · 统计胶囊（composer 底栏）

- 用途：底栏 token 用量/耗时，静态 span 或可点 button 两种形态共用一个类。
- 关键度量：padding **1px 8px** / 圆角 `radius-sm`（8px，**不是 999px**）/ 无边框、透明底 / 文字 `label-tertiary` / 字号 = 13px − 1 = **12px** / `tabular-nums` / 图标 14px / gap 6px / hover 与展开态换 `interactive-bg-hover` + `label-secondary`。
- 出处：`data/_dsh-ui/all/dsh-client-ui-chat/src/client/chat/StatsPills.module.css:8-54`

```css
.anchor{display:inline-flex;min-width:0;
  font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:20px}
.pill{display:inline-flex;align-items:center;gap:6px;box-sizing:border-box;max-width:100%;
  padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;
  color:var(--dsw-alias-label-tertiary);font:inherit;font-variant-numeric:tabular-nums;white-space:nowrap}
button.pill[aria-expanded='true'],button.pill:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.pill svg{width:14px;height:14px;flex:none}
```

## 6.2 Pill · 图标信息触发器（28px 高）

- 用途：同类信息的图标版胶囊，窄屏退化为 28px 圆形图标按钮。
- 关键度量：高 **28px** / padding 6px 8px / `radius-sm` / gap 4px / 文字 12px / 行高 24px / 图标 15px / ≤480px 时宽 28px、padding 6px、隐藏文字。
- 出处：`data/_dsh-ui/all/dsh-client-ui-chat/src/client/chat/TurnUsagePanel.module.css:19-35`、`:67-76`

```css
.trigger{display:inline-flex;align-items:center;gap:4px;min-width:0;height:28px;
  padding:6px 8px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;
  color:var(--dsw-alias-label-tertiary);font-size:12px;font-variant-numeric:tabular-nums;
  line-height:24px;white-space:nowrap;cursor:pointer}
@media (max-width:480px){.trigger{justify-content:center;width:28px;padding:6px}.trigger .label{display:none}}
```

## 7.1 Tag · 轨迹单元格标签（四色语义）

- 用途：表格首列的类型标签（System/User/Context/Message/Tool），底/字同族淡色。
- 关键度量：高 **22px** / padding **0 4px** / 圆角 `radius-xs`（4px）/ 字体 `--dsw-font-xs-strong-13`（500 13/20）/ 不换行 / 语义对：User = success-primary 字 + success-tertiary 底；Tool = warn-label 字 + warn-tertiary 底；System = label-secondary 字 + `bg-module-platform` 底。
- 出处：`data/_dsh-ui/all/dsh-client-ui-trajectory/src/client/TrajectoryCell.module.css:38-89`

```css
.tag{display:inline-flex;align-items:center;box-sizing:border-box;height:22px;
  max-width:100%;padding:0 4px;border-radius:var(--dsw-radius-xs);
  font:var(--dsw-font-xs-strong-13);white-space:nowrap}
.tagSystem{color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-module-platform)}
.tagUser{color:var(--dsw-alias-state-success-primary);background:var(--dsw-alias-state-success-tertiary)}
.tagTool{color:var(--dsw-alias-state-warn-label);background:var(--dsw-alias-state-warn-tertiary)}
```

## 7.2 Tag · 菜单内小标签（11px 灰底）

- 用途：菜单行尾的短标记（快捷键提示、来源）。
- 关键度量：padding **0 5px** / `radius-xs` / 底 `interactive-bg-hover` / 字 `label-secondary` / **11px / 16px**。
- 出处：`data/_dsh-ui/all/dsh-experimental-client-ui-forge/src/client/BaseMenu.module.css:105-113`

```css
.tag{flex:none;padding:0 5px;border-radius:var(--dsw-radius-xs);
  background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);
  font-size:11px;line-height:16px}
```

## 7.3 Chip · 全圆角状态胶囊（999px）

- 用途：评审页状态（Open/Merged…）；**全库唯一把 tag 做成 999px 的语义**——需要「胶囊感」时才用 999，普通 tag 用 4px。
- 关键度量：padding **1px 8px** / `border-radius:999px` + `corner-shape:round` / 底 `card-fill` / 字 `label-secondary` 12px / gap 4px。
- 出处：`data/_dsh-ui/all/dsh-experimental-client-ui-forge/src/client/review-page/ReviewPage.module.css:525-536`；同族 999px 描边胶囊 `data/_dsh-ui/all/dsh-client-ui-tool/src/client/tool/components/ToolRow.module.css:187-206`（padding 2px 8px / `0.5px solid border-l3` / 11px 16px / `bg-base`）

```css
.stateChip{display:inline-flex;flex:none;align-items:center;gap:4px;padding:1px 8px;
  border-radius:999px;corner-shape:round;background:var(--dsw-alias-card-fill);
  color:var(--dsw-alias-label-secondary);font-size:12px}
/* 描边胶囊：2px 8px + .5px border-l3 + 11px/16px */
.chipOutline{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;
  border:.5px solid var(--dsw-alias-border-l3);border-radius:999px;corner-shape:round;
  background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px}
```

## 8.1 状态点 · 6px 语义点

- 用途：行首/统计行的状态或分类色点，颜色由外部变量注入。
- 关键度量：**6×6 圆** / `background: var(--stats-tool-color, label-secondary)`（色由上游变量定，点本身不写死语义）/ `inline-block`。
- 出处：`data/_dsh-ui/all/dsh-experimental-client-ui-stats/src/client/stats.module.css:546-553`；同位徽标 `data/_dsh-ui/all/dsh-client-ui-settings-general/src/client/DesktopUpdateIndicator.module.css:38-49`（6px，absolute 右上 inset 2px，`errorDot` 用 currentColor）

```css
.dot{display:inline-block;width:6px;height:6px;border-radius:50%;corner-shape:round;
  background:var(--stats-tool-color,var(--dsw-alias-label-secondary))}
.badgeDot{position:absolute;inset-inline-end:2px;top:2px;width:6px;height:6px;
  border-radius:50%;corner-shape:round;background:var(--dsw-alias-brand-primary-new-colorprimary-new-color)}
```

## 8.2 状态点 · 未开始的空环（步骤占位）

- 用途：流程步骤「未开始」的占位环，与已完成图标同尺寸。
- 关键度量：**14×14** / `border:1.5px solid label-dimmed` / 圆 / 无填充；已完成 = `state-success-primary`、失败 = `state-error-primary`、运行中 = `label-primary` 文字。
- 出处：`data/_dsh-ui/all/dsh-experimental-client-ui-forge/src/client/WorktreeProgress.module.css:119-136`、`:99-113`

```css
.waiting{flex:none;box-sizing:border-box;width:14px;height:14px;
  border:1.5px solid var(--dsw-alias-label-dimmed);border-radius:50%;corner-shape:round}
.step[data-state='failed'],.failed{color:var(--dsw-alias-state-error-primary)}
.done{color:var(--dsw-alias-state-success-primary)}
```

## 9.1 危险 · 行内二次确认（图标按钮 → 带字红胶囊）

- 用途：列表行内「停止」，点一次后原地展开成带文字的红色胶囊，再点才生效——**不弹窗**。
- 关键度量：静止态 24×24 图标按钮（`radius-xs`，透明底，`label-tertiary`，hover 转 error）/ 待确认态 **高 20px**、padding **0 6px**、`radius-sm`、底 `color-mix(state-error-primary 12%, transparent)`、字 `state-error-primary`、gap 4px / 标签 **11px / 18px** / 20px 高度正好等于行内 padding 留白，所以切换不改变 28px 行高。
- 出处：`data/_dsh-ui/all/dsh-client-ui-jobs/src/client/JobsSection.module.css:188-233`（原文注释：「The armed press widens into a labeled danger pill so the confirm step is legible without hover; the state-error token is the one StateDot uses.」）

```css
.stop{min-width:24px;height:24px;margin:-2px -4px;padding:0;border:0;
  border-radius:var(--dsw-radius-xs);background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.stop:hover{color:var(--dsw-alias-state-error-primary)}
.stopArmed{gap:4px;height:20px;margin:0;padding:0 6px;border-radius:var(--dsw-radius-sm);
  background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent);
  color:var(--dsw-alias-state-error-primary)}
.stopLabel{font-size:11px;line-height:18px;white-space:nowrap}
```

## 9.2 危险 · 危险按钮（文字型 / 描边型）

- 用途：设置页删除等破坏性按钮，平时是红字透明底，hover 才出现 5% 红底。
- 关键度量：标准尺寸 **36px** 高 / padding **0 14px** / `radius-md` / 无边框 / 透明底 / 字 14px `state-error-primary` / hover 底 `interactive-bg-hover-danger` / disabled `opacity .4`；**行内紧凑版 28px / 0 10px / radius-sm / 12px 18px**。
- 出处：`data/_dsh-ui/all/dsh-client-ui-settings-models/src/client/ModelsSection.module.css:184-225`

```css
.dangerButton{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;
  height:36px;padding:0 14px;border:none;border-radius:var(--dsw-radius-md);background:transparent;
  color:var(--dsw-alias-state-error-primary);font:inherit;font-size:14px;line-height:22px;cursor:pointer}
.dangerButton:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger)}
.rowActions .dangerButton{height:28px;padding:0 10px;border-radius:var(--dsw-radius-sm);font-size:12px;line-height:18px}
.dangerButton:disabled{opacity:.4;cursor:default}
```

## 9.3 危险 · 主按钮改红（重绑 token）

- 用途：确认弹窗里的「确认删除」——形态仍是主按钮（实心），只把主色换红。
- 关键度量：**不新写组件**，只重绑 `--dsw-alias-button-primary-fill` / `--dsw-alias-button-primary-hover` 到 `state-error-primary` 两个变量；另一种做法是把描边按钮的 `--dsh-button-outline-color` 改红（见 §9.4）。
- 出处：`data/_dsh-ui/all/dsh-client-ui-plugin-manager/src/client/PluginManagerPage.module.css:1413-1416`；描边做法 `data/_dsh-ui/all/dsh-client-ui-schedule/src/client/TaskManagerPage.module.css:1366-1371`

```css
.dangerPrimary{
  --dsw-alias-button-primary-fill:var(--dsw-alias-state-error-primary);
  --dsw-alias-button-primary-hover:var(--dsw-alias-state-error-primary);
}
.dangerOutline{color:var(--dsw-alias-state-error-primary);
  --dsh-button-outline-color:var(--dsw-alias-state-error-primary)}
```

## 9.4 危险 · 二次确认弹窗（形态与度量）

- 用途：团队停用、任务删除等不可逆操作走**居中弹窗**（不是行内）。
- 关键度量：宽 `min(440px, 100%)`（任务删除弹窗只限 `max-height: calc(100dvh - 48px)`）/ 正文 14px 行高 22px `label-secondary` / 段间距 12px / 内容区 `overflow-y:auto` + `overscroll-behavior:contain` / 被删对象长文本 `-webkit-line-clamp:3`、13px 22px `label-secondary` / 确认按钮走 §9.3 红色 / 弹窗内滚动条换成 l2 一档。
- 出处：`data/_dsh-ui/all/dsh-client-ui-agent-team/src/client/TeamDisableConfirmation.module.css:3-32`；`data/_dsh-ui/all/dsh-client-ui-schedule/src/client/TaskManagerPage.module.css:1346-1387`

```css
.dialog{width:min(440px,100%);max-height:100%}
.content{min-height:0;overflow-y:auto;overscroll-behavior:contain}
.copy{min-width:0;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary);font-size:14px;line-height:22px}
.copy p{margin:0}.copy p+p{margin-top:12px}
.confirmDialog{box-sizing:border-box;max-height:calc(100dvh - 48px)}
.confirmPrompt{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;line-clamp:3;
  margin:0;overflow:hidden;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:22px;white-space:pre-wrap}
```

## 9.5 危险 · 菜单里的破坏性行

- 用途：右键/更多菜单中的「删除」行。
- 关键度量：文字与图标同时 `state-error-primary` / hover 底 `interactive-bg-hover-danger` / 键盘 focus 同底色；不是红底白字。
- 出处：`data/_dsh-ui/all/dsh-client-ui-schedule/src/client/TaskMenu.module.css:169-186`（原文注释：「Destructive row: error text/icon, danger hover fill.」）

```css
.danger{color:var(--dsw-alias-state-error-primary)}
.danger .itemIcon{color:var(--dsw-alias-state-error-primary)}
.danger:hover:not(:disabled),.danger:focus-visible:not(:disabled){
  background:var(--dsw-alias-interactive-bg-hover-danger)}
```

## 10. 取证限制与反面清单

- **文案与按钮顺序无证据**：仓库只分发 `*.module.css`（`data/_dsh-ui/all/*/src/client/*.module.css` 为唯一文件类型，`glob` 全库 `*.tsx` 仅命中 `theme` 包的 4 个设置行组件），`theme/locale/zh.json` 也只含主题设置文案。因此「取消/删除」左右顺序、按钮 label 无法从本素材得出，**不臆造**；能证的只有形态：§9.1 行内确认、§9.4 弹窗确认、§9.3 实心/描边红按钮三种并存。
- **primitives 未分发**：`Tag` / `Pill` / `StateDot` / `Toast` 的真实实现不可见；本文的 badge/pill/tag/状态点全部是**消费方自写配方**（`ExitCodeBadge`、`StatsPills`、`TrajectoryCell`、`ToolDetails`、`stats.module.css`），复刻时按这些尺寸自建即可，不要宣称与原库一致。
- **危险色不新造**：全库危险态只用 `--dsw-alias-state-error-primary` / `--dsw-alias-interactive-bg-hover-danger` 两个 token，红底一律用 `color-mix(... 8%~12%, transparent)` 淡染，没有一处写死 hex。
- **动效三条曲线口径**：骨架/占位脉冲 `2s cubic-bezier(.36,0,.64,1)` 只改 opacity；扫光 `3s linear` 只改 translateX；转圈 `0.8s`(20px 环) / `1s`(小图标) linear 只改 rotate。全部配 `prefers-reduced-motion: reduce → animation: none`。
