# DSH UI 容器与页面骨架 · 取证（只读取证，未改动任何源码）

素材：`data/_dsh-ui/all/*/src/client/**/*.module.css`（226 个 CSS Module）+ token 源头 `data/_dsh-ui/all/dsh-client-ui-theme/src/styles/base.css`。
限制：`@deepseek-ai/dsh-client-ui-primitives`（Button/Input/Modal/SettingsShell 等基础组件）的 CSS 未随包分发，本文只用**消费方自写配方 + token 值**，基础组件内部度量一律不写。

## 0. 底层 token（所有度量都引用这里）

- 圆角阶：`--dsw-radius-xs: 4px / -sm: 8px / -md: 12px / -lg: 16px / -xl: 20px / -panel: 28px`
- 动效曲线：`--ds-ease-in-out: cubic-bezier(0.4, 0, 0.2, 1)`；时长 `0.2s / 0.1s(fast) / 0.3s(slow)`
- 卡片材质别名：`--dsw-alias-settings-card-fill = --dsw-alias-bg-layer-2`，`--dsw-alias-settings-card-stroke = --dsw-alias-border-l4`
- 出处：`data/_dsh-ui/all/dsh-client-ui-theme/src/styles/base.css:15-24`、`:33-34`

```css
:root {
  --dsw-radius-xs: 4px;  --dsw-radius-sm: 8px;  --dsw-radius-md: 12px;
  --dsw-radius-lg: 16px; --dsw-radius-xl: 20px; --dsw-radius-panel: 28px;
  --ds-ease-in-out: cubic-bezier(0.4, 0, 0.2, 1);
  --ds-transition-duration: 0.2s;
}
```

## 1. 设置卡片（provider 卡片 · 标准形态）

- 用途：设置页里一张可点/可展开的配置卡（模型 provider、插件版本面板）
- 关键度量：边框 `0.5px solid var(--dsw-alias-settings-card-stroke)`（=border-l4）／圆角 `var(--dsw-radius-xl)` 20px／内边距 `12px 14px`／纵向 gap 16px／背景 `--dsw-alias-settings-card-fill`（=bg-layer-2）
- 出处：`data/_dsh-ui/all/dsh-client-ui-settings-models/src/client/ModelsSection.module.css:55-63`

```css
.card {
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  background: var(--dsw-alias-settings-card-fill);
  border-radius: var(--dsw-radius-xl);
  padding: 12px 14px;
  display: flex; flex-direction: column; gap: 16px;
}
```

## 2. 设置卡片 · 消息内 action card（有头/有体/有页脚）

- 用途：对话流里的操作卡（区别于设置页卡片：外边距 16px、圆角 16px、内边距 12px 20px 20px）
- 关键度量：边框 `0.5px solid var(--dsw-alias-border-l2)`／圆角 `--dsw-radius-lg` 16px／`overflow: hidden`／背景 `--dsw-alias-bg-layer-1`／body 内边距 `12px 20px 20px`／标题 16px/500/1.5／正文 13px/1.7 次级色／页脚右对齐 gap 12px
- 出处：`data/_dsh-ui/all/dsh-client-ui-action-cards/src/client/Card.module.css:2-8`

```css
.card { margin: 16px 0; border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg); overflow: hidden;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.body { padding: 12px 20px 20px; }
.title { font-size: 16px; font-weight: 500; line-height: 1.5; }
.text { margin: 8px 0 0; font-size: 13px; line-height: 1.7;
  color: var(--dsw-alias-label-secondary); }
.footer { display: flex; align-items: center; justify-content: flex-end;
  gap: 12px; margin-top: 12px; }
```

## 3. 设置卡片 · 折叠版本面板（summary 行 + 展开体）

- 用途：可展开的「版本/详情」面板，一张卡 = 一个 64px summary 行 + 展开内容
- 关键度量：外层 `0.5px` 卡边框 + `--dsw-radius-xl` + `overflow: hidden`；summary `min-height: 64px`、内边距 `12px 16px`、gap 12px、hover `--dsw-alias-interactive-bg-hover`、展开时底色 `--dsw-alias-bg-module-platform`；展开体 `padding: 0 16px` + `border-top: 0.5px solid var(--dsw-alias-border-l2)`
- 出处：`data/_dsh-ui/all/dsh-client-ui-plugin-manager/src/client/PluginManagerPage.module.css:1881-1921`、`:1992-1995`

```css
.versionPanel {
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-xl);
  background: var(--dsw-alias-settings-card-fill);
}
.versionSummary { display: flex; align-items: center; gap: 12px;
  width: 100%; min-height: 64px; padding: 12px 16px; border: 0;
  background: transparent; text-align: left; }
.versionSummary[aria-expanded='true'] { background: var(--dsw-alias-bg-module-platform); }
.versionBody { padding: 0 16px; border-top: 0.5px solid var(--dsw-alias-border-l2); }
```

## 4. 设置卡片 · 无边框「模块填充」卡（编辑器/灰面板）

- 用途：卡片内的二级面（编辑区、灰面板），不加第二道描边，只换底色
- 关键度量：圆角 `--dsw-radius-lg` 16px／背景 `--dsw-alias-bg-module-platform`／内边距 `14px 16px`／gap 14px；嵌套在已有卡内时 `background: none; padding: 0`
- 出处：`data/_dsh-ui/all/dsh-client-ui-settings-models/src/client/ModelsSection.module.css:241-248`、`:399-415`；同配方见 `dsh-client-ui-settings-web-search/src/client/WebSearchCard.module.css:84-90`（`padding: 0 16px`，圆角 md）

```css
.editor { border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-module-platform);
  padding: 14px 16px; display: flex; flex-direction: column; gap: 14px; }
.panel  { display: flex; flex-direction: column; padding: 0 16px;
  border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-module-platform); }
.addCard .editor { background: none; padding: 0; }   /* 嵌套降级 */
```

## 5. 设置分区（section 外壳：标题 + 描述 + 行栈）

- 用途：设置页一个分区：`gap: 24px` 的纵向栈，标题 16/24/500，描述 14/22 三级色，内容列限宽 720px
- 关键度量：分区 `display: flex; flex-direction: column; gap: 24px; max-width: 720px`；标题 `16px/24px/500`；描述 `14px/22px` + `--dsw-alias-label-tertiary`；分区之间 `margin-top: 32px`（web-search 变体）
- 出处：`data/_dsh-ui/all/dsh-client-ui-settings-models/src/client/ModelsSection.module.css:8-29`、`dsh-client-ui-settings-web-search/src/client/WebSearchCard.module.css:12-27`

```css
.section { display: flex; flex-direction: column; gap: 24px; max-width: 720px;
  color: var(--dsw-alias-label-primary); }
.section + .section { margin-top: 32px; }          /* 分区之间 */
.title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; }
.intro { margin: 0; font-size: 14px; line-height: 22px;
  color: var(--dsw-alias-label-tertiary); }
```

- 变体（设置分区里的小节标题 + 计数）：`sectionHead` baseline 对齐 gap 10px，`sectionTitle` 14/20/500，`sectionCount` 12/18 次级色，小节内容 gap 12px，小节之间 gap 32px —— `data/_dsh-ui/all/dsh-client-ui-plugin-manager/src/client/PluginManagerPage.module.css:1530-1560`

## 6. 设置分区 · 行列表（行栈容器与末行去分隔线）

- 用途：分区内承载多行「左标题右控件」，行自带分隔线，容器负责去掉最后一行
- 关键度量：行栈 `display: flex; flex-direction: column; width: 100%`；末行 `border-bottom: none`（按 slot 选择器兜底）
- 出处：`data/_dsh-ui/all/dsh-client-ui-settings-general/src/client/GeneralSection.module.css:6-13`

```css
.section { display: flex; flex-direction: column; width: 100%; }
.section > [data-slot='settings.general.item'] > :last-child { border-bottom: none; }
```

## 7. 设置项行 · 左标题右控件（标准行，含描述）

- 用途：设置页最常见的行：左标题（+ 可选 12px 描述），右侧控件，行底 0.5px 分隔线
- 关键度量：`padding: 16px 0`／`border-bottom: 0.5px solid var(--dsw-alias-border-l2)`／`justify-content: space-between`／gap 24px／标题 14px/20px／描述 `margin-top: 4px`、12px/18px、次级色
- 出处：`data/_dsh-ui/all/dsh-client-ui-action-cards/src/client/SettingsRow.module.css:3-25`

```css
.row { display: flex; align-items: center; justify-content: space-between;
  gap: 24px; padding: 16px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
.title { font-size: 14px; line-height: 20px; }
.description { display: flex; align-items: center; gap: 4px; margin-top: 4px;
  color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
```

## 8. 设置项行 · 左文右选择器 pill（chat 偏好 / 权限预设，两处逐字相同）

- 用途：标题+描述成列在左，右侧一个 36px 高的 pill 选择器
- 关键度量：行 `padding: 16px 0` + 行底 `0.5px solid var(--dsw-alias-border-l2)` + gap 8px；左列 gap 4px、`padding-right: 48px`（<768px 降到 16px）；标题 14px/22px/400；描述 12px/18px/400 三级色；pill `height: 36px`、`padding: 0 14px`、`border-radius: var(--dsw-radius-md)`、无边框、底色 `--dsw-alias-bg-module-platform`、hover `--dsw-alias-interactive-bg-hover`
- 出处：`data/_dsh-ui/all/dsh-client-ui-chat/src/client/settings/PreferenceRow.module.css:5-58`；`data/_dsh-ui/all/dsh-client-ui-permission-presets/src/client/PermissionRow.module.css:4-57`

```css
.row { display: flex; align-items: center; gap: 8px; padding: 16px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
.rowText { flex: 1; min-width: 0; display: flex; flex-direction: column;
  gap: 4px; padding-right: 48px; }
.title { font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-primary); }
.desc  { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.selector { display: inline-flex; align-items: center; gap: 12px; height: 36px;
  padding: 0 14px; border: none; border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform); font-size: 14px; line-height: 22px; }
```

## 9. 设置项行 · 单行纯文本行（无控件）

- 用途：只显示一行文本的设置行（版本号、标题类）
- 关键度量：`padding: 16px 0`、14px/22px、主文本色、`overflow-wrap: anywhere`（**无**分隔线）
- 出处：`data/_dsh-ui/all/dsh-client-ui-settings-general/src/client/CurrentVersionRow.module.css:2-7`

```css
.row { padding: 16px 0; color: var(--dsw-alias-label-primary);
  font-size: 14px; line-height: 22px; overflow-wrap: anywhere; }
```

## 10. 设置分区 · 字段面板（面板内字段用 0.5px 内分隔线）

- 用途：灰面板里一列字段，字段之间只有 hairline，字段自身 `padding: 12px 0`
- 关键度量：面板 `padding: 0 16px`、圆角 md、底色 module-platform；字段 `padding: 12px 0`、gap 6px；字段间 `border-top: 0.5px solid var(--dsw-alias-border-l2)`；字段标签 13px/500
- 出处：`data/_dsh-ui/all/dsh-client-ui-settings-web-search/src/client/WebSearchCard.module.css:84-123`

```css
.panel { display: flex; flex-direction: column; padding: 0 16px;
  border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-module-platform); }
.panelField { display: flex; flex-direction: column; gap: 6px; padding: 12px 0; }
.panel > * + .panelField { border-top: 0.5px solid var(--dsw-alias-border-l2); }
.panelLabel { font-size: 13px; font-weight: 500; line-height: 1.5; }
```

## 11. 列表行 · 页面级卡片行（插件/任务列表，hover 面外扩 8px）

- 用途：整页列表的一行，可点整行；hover 底色外扩到内容列之外 8px，内容仍与页头对齐
- 关键度量：`margin: 0 -8px`／`border-radius: var(--dsw-radius-xl)`／行头 `padding: 8px`、gap 14px、图标 48×48（`0.5px solid var(--dsw-alias-border-l3)`、圆角 lg）／标题 14px/20px/500／描述 13px/18px 三级色、单行截断／行间 gap 2px／hover `--dsw-alias-interactive-bg-hover`
- 出处：`data/_dsh-ui/all/dsh-client-ui-plugin-manager/src/client/PluginManagerPage.module.css:376-386`、`:388-418`、`:445-452`、`:506-514`、`:469-473`

```css
.cards { display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; list-style: none; }
.card { margin: 0 -8px; border-radius: var(--dsw-radius-xl); }
.cardHead { display: flex; align-items: center; gap: 14px; padding: 8px; }
.cardIcon { width: 48px; height: 48px; border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-lg); }
.cardTitle { font-size: 14px; line-height: 20px; font-weight: 500; }
.cardDesc { font-size: 13px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
@media (hover: hover) { .cardLink:hover { background: var(--dsw-alias-interactive-bg-hover); } }
```

## 12. 列表行 · 细行（详情里的子行，12px 上下、行底 hairline）

- 用途：详情页里的普通行（组件/依赖列表），只有行底线，没有圆角底
- 关键度量：`padding: 12px 2px`／`border-bottom: 0.5px solid var(--dsw-alias-border-l2)`／末行去线／行内 gap 16px、图标 40×40 圆角 md
- 出处：`data/_dsh-ui/all/dsh-client-ui-plugin-manager/src/client/PluginManagerPage.module.css:1609-1624`、`:1631-1648`

```css
.rows { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; }
.row { padding: 12px 2px; border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
.row:last-child { border-bottom: 0; }
.rowLine { display: flex; align-items: center; gap: 16px; min-width: 0; }
```

## 13. 列表行 · 任务列表行（8px 内边距 + lg 圆角 + hover 底色）

- 用途：任务/自动化列表的一行，hover 面是整行圆角块
- 关键度量：`padding: 8px`／`border-radius: var(--dsw-radius-lg)`／gap 12px／标题 500 权重、行高 23px／摘要 13px/21px 三级色、`margin-top: 2px`／选中与 hover 同为 `--dsw-alias-interactive-bg-hover`／行间 gap 2px
- 出处：`data/_dsh-ui/all/dsh-client-ui-schedule/src/client/TaskManagerPage.module.css:300-328`、`:347-380`

```css
.listRows { display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; list-style: none; }
.row { display: flex; align-items: flex-start; gap: 12px; width: 100%;
  padding: 8px; border-radius: var(--dsw-radius-lg); text-align: left; }
.rowTitle { overflow: hidden; font-weight: 500; line-height: 23px;
  text-overflow: ellipsis; white-space: nowrap; }
.rowSummary { display: block; margin-top: 2px; color: var(--dsw-alias-label-tertiary);
  font-size: 13px; line-height: 21px; }
@media (hover: hover) { .row:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.selectedRow { background: var(--dsw-alias-interactive-bg-hover); }
```

## 14. 列表行 · 侧栏紧凑行（32px 高，12px 圆角，无分隔线）

- 用途：侧栏 workspace / session 行；靠 hover 底色而不是分隔线区分
- 关键度量：`height: 32px`／`border-radius: var(--dsw-radius-md)`／`padding: 0 8px`（起始侧由 sidebar 变量计算）／标题 14px/20px／hover 与 selected 同为 `--dsw-alias-interactive-bg-hover`／搜索行变体 `min-height: 48px` + 圆角 lg + `padding: 4px …`
- 出处：`data/_dsh-ui/all/dsh-client-ui-workspace/src/client/rows/Rows.module.css:3-28`、`:34-60`、`:114-128`

```css
.sessionRow { display: flex; align-items: center; height: 32px; box-sizing: border-box;
  border-radius: var(--dsw-radius-md); padding: 0 8px; cursor: pointer;
  color: var(--dsw-alias-label-primary); }
.title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 14px; line-height: 20px; }
@media (hover: hover) { .projectRow:hover,
  .sessionRow:hover { background-color: var(--dsw-alias-interactive-bg-hover); } }
.sessionRow.selected { background-color: var(--dsw-alias-interactive-bg-hover); }
```

## 15. 表格 · 轨迹表（表头 sticky 30px + 行 30px + 0.5px 分隔 + 悬停）

- 用途：密集数据表（trajectory）；表头吸顶、行高 30px、表头与行的分隔线粗细相同但色阶不同（表头 l2、行 l1）
- 关键度量：`border-spacing: 0; table-layout: fixed`；`th`：`position: sticky; top: 0; z-index: 3`、`height: 30px`、`padding: 0 8px`、`border-bottom: 0.5px solid var(--dsw-alias-border-l2)`、文字 `--dsw-alias-label-tertiary`、底色 `--dsw-specific-sidebar-fill`、字 12px/500；`td`：`height: 30px`、`padding: 0 8px`、`border-bottom: 0.5px solid var(--dsw-alias-border-l1)`、单行省略；行 hover `--dsw-alias-interactive-bg-hover`（仅 `hover: hover` 设备）、选中 `--dsw-alias-interactive-bg-active`；**无斑马纹**
- 出处：`data/_dsh-ui/all/dsh-client-ui-trajectory/src/client/TrajectoryTable.module.css:103-117`、`:131-148`、`:155-163`、`:187-195`、`:218-220`

```css
.table { width: 100%; border-spacing: 0; table-layout: fixed;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.table th { position: sticky; top: 0; z-index: 3; box-sizing: border-box;
  height: 30px; padding: 0 8px; border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-tertiary); background: var(--dsw-specific-sidebar-fill);
  font-weight: 500; text-align: left; white-space: nowrap; }
.table td { box-sizing: border-box; height: 30px; padding: 0 8px; overflow: hidden;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
  text-overflow: ellipsis; white-space: nowrap; }
@media (hover: hover) {
  .table tbody tr:not([data-selected='true']):hover { background: var(--dsw-alias-interactive-bg-hover); }
}
.table tbody tr[data-selected='true'] { background: var(--dsw-alias-interactive-bg-active); }
```

- 折叠摘要行变体：行高降到 `20px`（`TrajectoryTable.module.css:755-759`）

## 16. 表格 · 检查器表（最小表格配方，30px 行 + 4px/8px 单元格）

- 用途：最精简的表格写法，适合直接抄
- 关键度量：`border-collapse: collapse; table-layout: fixed`；`th` sticky 且底色 `--dsw-alias-bg-module-platform`；`th/td` 同为 `height: 30px`、`padding: 4px 8px`、`border-bottom: 0.5px solid var(--dsw-alias-border-l1)`、单行省略；`tr:hover` 与 `.selected` 均 `--dsw-alias-interactive-bg-hover`；sticky 行 hover 保持模块底色（不被 hover 覆盖）
- 出处：`data/_dsh-ui/all/dsh-experimental-session-inspector/src/client/views/inspector.module.css:37-39`、`:84-92`

```css
.table { width: 100%; table-layout: fixed; border-collapse: collapse; }
.table th { position: sticky; top: 0; z-index: 10;
  background: var(--dsw-alias-bg-module-platform); text-align: left; }
.table th, .table td { box-sizing: border-box; height: 30px; padding: 4px 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
@media (hover: hover) { .table tr:hover { background: var(--dsw-alias-interactive-bg-hover); } }
```

## 17. 页面容器 · 960px 内容列 + 响应式内边距

- 用途：一级页面（插件、任务）共用的内容列：`max-width: 960px`，内边距 `clamp(24px, 4vw, 48px)`，<768px 固定 20px
- 关键度量：页 `padding: 0 var(--plugin-page-inset)`（inset = `clamp(24px, 4vw, 48px)`；≤767px 为 20px）／每个直接子项 `width: 100%; max-width: 960px`／滚动体 `padding: 0 inset 48px`、`gap: 32px`、`overflow-y: auto`／顶部 28px 内边距归页头行而不是页面
- 出处：`data/_dsh-ui/all/dsh-client-ui-plugin-manager/src/client/PluginManagerPage.module.css:11-44`、`:34-38`、`:66-87`；等价写法 `dsh-client-ui-schedule/src/client/TaskManagerPage.module.css:40-56`（`max-width: calc(960px + 2 * clamp(24px, 4vw, 48px)); margin: 0 auto`）

```css
.page {
  --page-inset: clamp(24px, 4vw, 48px);
  --page-top-inset: 28px;
  display: flex; flex-direction: column; align-items: center;
  box-sizing: border-box; height: 100%;
  padding: 0 var(--page-inset);            /* 顶部 28px 归页头行 */
  color: var(--dsw-alias-label-primary);
}
@media (max-width: 767px) { .page { --page-inset: 20px; } }
.page > * { flex: none; width: 100%; max-width: 960px; }
.pageBody { flex: 1; min-height: 0; display: flex; flex-direction: column;
  align-items: center; gap: 32px; padding: 0 var(--page-inset) 48px;
  overflow-y: auto; }
```

## 18. 页头 · 标题 + 副标题 + 右侧动作区

- 用途：一级页面的页头：左标题（20/28/500）+ 副标题（13/20 次级色），右侧工具区右对齐，可换行
- 关键度量：页头 `display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 16px`、`padding-top: 28px`；标题 `margin: 0; font-size: 20px; line-height: 28px; font-weight: 500`；副标题 `margin: 4px 0 0`、13px/20px 次级色、gap 4px；工具区 `flex-wrap: wrap; justify-content: flex-end; gap: 8px 16px`；页头标题块 `order: 1`、工具区 `order: 2`
- 出处：`data/_dsh-ui/all/dsh-client-ui-plugin-manager/src/client/PluginManagerPage.module.css:164-225`；同度量 `dsh-client-ui-schedule/src/client/TaskManagerPage.module.css:59-98`

```css
.pageHead { display: flex; flex-wrap: wrap; align-items: flex-start;
  justify-content: space-between; gap: 16px; box-sizing: border-box;
  padding-top: 28px; }
.pageTitle { margin: 0; font-size: 20px; font-weight: 500; line-height: 28px; }
.pageIntro { display: flex; align-items: center; gap: 4px; margin: 4px 0 0;
  font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
.toolbar { display: flex; flex: 0 1 auto; flex-wrap: wrap; align-items: center;
  justify-content: flex-end; gap: 8px 16px; white-space: nowrap; }
```

- 页头按钮度量（页面级动作）：`height: 32px; padding: 0 12px; border-radius: var(--dsw-radius-md); font-size: 13px; line-height: 20px` —— `TaskManagerPage.module.css:101-107`
- 页头下分隔线（紧凑态）：`border-bottom: 0.5px solid var(--dsw-alias-border-l3)` —— `PluginManagerPage.module.css:154-162`、`:1765-1772`

## 19. 页面骨架 · 设置面板（824×800 双栏，标题行 54px）

- 用途：设置页不是普通页面，是 824×800 的模态面板：左 212px 导航栏 + 右内容列，两栏各有自己的滚动
- 关键度量：面板 `width: 824px; height: min(800px, calc(100vh - 2 * max(24px, var(--dsh-frame-overlay-top, 24px))))`、`max-width: calc(100vw - 48px)`、`border-radius: var(--dsw-radius-panel)` 28px、底色 `--dsw-alias-bg-layer-2`、阴影 `--dsw-elevation-prominent`、`overflow: hidden`；导航栏 `padding: 10px 12px 0`、单元格 40px 高 + `--dsw-radius-md`、`padding: 9px 16px 9px 12px`、gap 4px、激活色 `--dsw-specific-sidebar-nav-item-active`；标题行 `height: 54px; padding: 20px 14px 8px 10px`；内容列 `padding: 0 24px 24px; overflow-y: auto`
- 出处：`data/_dsh-ui/all/dsh-client-ui-settings-general/src/client/SettingsRoot.module.css:111-134`、`:142-202`、`:218-236`、`:261-267`

```css
.panel {
  display: grid; grid-template-columns: 212px minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-areas: 'title header' 'nav options';
  width: 824px;
  height: min(800px, calc(100vh - 2 * max(24px, var(--dsh-frame-overlay-top, 24px))));
  max-width: calc(100vw - 48px);
  border-radius: var(--dsw-radius-panel); overflow: hidden;
  background: var(--dsw-alias-bg-layer-2); box-shadow: var(--dsw-elevation-prominent);
}
.nav { padding: 10px 12px 0; }
.navCell { height: 40px; padding: 9px 16px 9px 12px; border-radius: var(--dsw-radius-md);
  font-size: 14px; line-height: 22px; }
.navCell.active { background: var(--dsw-specific-sidebar-nav-item-active); }
.header { height: 54px; padding: 20px 14px 8px 10px; }
.options { padding: 0 24px 24px; overflow-y: auto; }
```

- 面板标题（左栏顶部）：`padding: 22px 12px 8px 24px; font-size: 16px; line-height: 24px; font-weight: 500` —— 同上 `:155-162`

## 20. 页面骨架 · 双栏详情（左列表 + 右详情，0.5px 竖分隔）

- 用途：任务页/轨迹页：左列表列 + 右详情列，分隔线 0.5px，详情列宽 47%（轨迹为 `clamp(320px, 38%, 440px)`）
- 关键度量：详情列 `border-left: 0.5px solid var(--dsw-alias-border-l4)`（任务）／`0.5px solid var(--dsw-alias-border-l2)`（轨迹）；详情栏顶部条 `height: 44px; padding: 0 24px; border-bottom: 0.5px solid var(--dsw-alias-border-l3)`；滚动区 `padding: 24px 24px 28px`；栏内 gutter 变量 `--detail-gutter: 24px`（≤1100px 20px、≤400px 16px）
- 出处：`data/_dsh-ui/all/dsh-client-ui-schedule/src/client/TaskManagerPage.module.css:507-517`、`:630-640`、`:720-729`、`:1404-1444`；`dsh-client-ui-trajectory/src/client/TrajectoryTable.module.css:890-931`

```css
.detail { --detail-gutter: 24px; display: flex; flex: 0 0 47%; flex-direction: column;
  min-width: 0; min-height: 0;
  border-left: 0.5px solid var(--dsw-alias-border-l4); background: var(--dsw-alias-bg-base); }
.detailTabsBar { display: flex; align-items: center; justify-content: space-between;
  gap: 20px; height: 44px; padding: 0 var(--detail-gutter);
  border-bottom: 0.5px solid var(--dsw-alias-border-l3); }
.detailScroll { flex: 1; min-height: 0; overflow: auto;
  padding: 24px var(--detail-gutter) 28px; }
@media (max-width: 1100px) { .detail { --detail-gutter: 20px; } }
```

## 21. 页脚动作条 · 非吸顶（滚动区之下的固定动作行）

- 用途：编辑面板底部「保存/放弃」动作条；不随内容滚动，靠 `flex-shrink: 0` + 上边框分界，**不是** `position: sticky`
- 关键度量：`display: flex; flex-shrink: 0; justify-content: flex-end; gap: 8px`、`padding: 20px var(--detail-gutter)`、`border-top: 0.5px solid var(--dsw-alias-border-l4)`、底色 `--dsw-alias-bg-base`；按钮 `height: 32px; font-size: 13px`
- 出处：`data/_dsh-ui/all/dsh-client-ui-schedule/src/client/TaskManagerPage.module.css:1297-1312`

```css
.saveFooter { display: flex; flex-wrap: wrap; flex-shrink: 0; align-items: center;
  justify-content: flex-end; gap: 8px;
  padding: 20px var(--detail-gutter);
  border-top: 0.5px solid var(--dsw-alias-border-l4);
  background: var(--dsw-alias-bg-base); }
.saveFooter > button { height: 32px; font-size: 13px; }
```

## 22. 粘性页脚 · 全仓唯一的 sticky footer（composer 座）

- 用途：对话输入区「座」吸在滚动体底部；这是素材里唯一的 sticky footer 形态，设置/插件/任务页都没有 sticky 动作条
- 关键度量：`position: sticky; bottom: 0; margin-top: auto; z-index: 9`、`will-change: transform`、`overflow-anchor: none`；顶部有固定 36px 渐变遮罩带
- 出处：`data/_dsh-ui/all/dsh-client-ui-conversation/src/client/skeleton/ConversationRoot.module.css:598-624`

```css
.composerSeat {
  position: sticky; bottom: 0; margin-top: auto; z-index: 9;
  will-change: transform; overflow-anchor: none;
}
```

## 23. 表格/列表之外的补充：0.5px 半像素写法清单（可抄的三种写法）

- 用途：复刻时最容易写错的地方——全仓统一用 `0.5px` 实线，不用 `1px` 也不缩放；需要「更淡」时换色阶（l4→l3→l2→l1）而不是换宽度
- 关键度量：`border: 0.5px solid <token>`（盒）/ `border-bottom: 0.5px solid <token>`（行分隔）/ `border-inline: Npx solid transparent` + `background-clip: padding-box`（侧栏行用透明边模拟内缩，不占额外宽度）/ 竖向 hairline 用 `width: 0.5px; background: <token>`
- 出处：`dsh-client-ui-action-cards/src/client/SettingsRow.module.css:9`；`dsh-client-ui-workspace/src/client/rows/Rows.module.css:8-10`；`dsh-client-ui-schedule/src/client/TaskManagerPage.module.css:1181-1189`

```css
.row { border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
.sidebarRow { border-inline: var(--dsh-sidebar-paint-inset) solid transparent;
  background-clip: padding-box; }          /* 透明边当内缩，不吃宽度 */
.timeline::before { position: absolute; width: 0.5px;
  background: var(--dsw-alias-border-l3); }  /* 竖 hairline */
```

## 24. 取证缺口（不要编造）

- **基础组件 CSS 缺失**：Button / Input / Modal / Switch / Select / Menu / Tooltip / SettingsShell 的尺寸与配色在 `@deepseek-ai/dsh-client-ui-primitives` 内，素材未分发。本文只给消费方覆盖写法（如 `.rowActions .secondaryButton { height: 28px; padding: 0 10px; border-radius: var(--dsw-radius-sm); font-size: 12px; line-height: 18px }` —— `dsh-client-ui-settings-models/src/client/ModelsSection.module.css:207-215`）。
- **斑马纹：全仓 0 处**（`grep nth-child(even|odd|2n)` 在 226 个 module.css 中无匹配）。表格区分行靠 hover/selected 底色，不靠条纹。
- **设置分区外壳**：分区标题/描述的容器由 primitives 的 settings 外壳提供，消费方只写 `.section { flex column }` 与限宽；本文第 5 条给的是消费方能控制的度量。
- **粘性页脚**：仅 composer 座一处（第 22 条）；设置页/插件页/任务页无 sticky 动作条。
