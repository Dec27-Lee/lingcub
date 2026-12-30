# 参考项目配置页 UI 审计（feishu-bridge-claude `setup/config-ui/`）

> 取证：2026-11-30，只读。范围 `E:\Develop_E\feishu-bridge-claude\setup\config-ui\`：
> `page.html`（1865 行，单文件：CSS 14–507、HTML 509–555、JS 557–1863）、`server.js`（415 行）、
> `restart.js`（149 行）、`system.js`（108 行）。
> 行号口径：不带文件名的 `N`、`` `:N` ``、`` `N-M` `` 一律指 `page.html`；其它文件显式写 `server.js:N`。
> 用途：lingcub 桌面面板重构时对照。事实集中在 §1–§6、§8，判断集中在 §7 的「建议 / 不建议」两列。

## 0. 一句话定位

页面是「schema 驱动」的通用配置面板：页面只认 `x-ui`（page / group / widget / unit / fields / itemSummary …），
不认任何业务配置项；导航页、分组、控件类型、卡片编辑器的字段全部由后端 schema（`CONFIG.dumpSchema`）决定（`server.js:68-77`）。

---

## 1. 页面骨架

### 1.1 DOM 层级（`page.html:511-555`）

```
body
└─ div.shell (CSS 79)                     flex 行、height:100vh、overflow:hidden
   ├─ aside (CSS 81, HTML 512)            width 208px / flex 0 0 208px
   │  ├─ div.brand (HTML 513)             ← 标题 + 收起侧栏按钮
   │  ├─ nav#nav (HTML 517)               ← 由 buildNav() 生成，空容器起步
   │  └─ div.sidefoot#sidefoot (HTML 518) ← 只放 config.json 路径
   └─ section.panel (HTML 521, CSS 126)   flex 列、min-width:0
      ├─ div.topbar (HTML 522)           ← h1#title / span.topq#subtitle / spacer / 恢复本页默认
      ├─ div.scroll#page (HTML 528)      ← 唯一的滚动容器；初始内容是「正在读取配置…」
      └─ div.actions (HTML 529)          ← 保存并重启 / 保存 / 只看改动 / #msg
dialog#dlg (538)                         改动预览（只读 + 写入确认）
dialog#pol-dlg.polform (548)             卡片单项编辑弹窗
```

两个 `<dialog>` 都在 `.shell` 之外（`538`、`548`），与面板同级；都用原生 `showModal()`（`1757`、`1169`）。

### 1.2 宽度与粘性

| 区块 | 尺寸 / 行为 | 行号 |
|---|---|---|
| `aside` | `208px`，收起后 `64px`（`.rail`） | 82、159 |
| 侧栏边框 | `border-right: 1px solid var(--line)` | 83 |
| 侧栏内边距 | `14px 0 10px`，`flex-direction: column` | 85 |
| 收起动画 | `transition: width .16s ease, flex-basis .16s ease` | 84 |
| `.panel` | `flex:1 1 auto`，`display:flex; flex-direction:column; min-width:0` | 126 |
| `.topbar` | `padding:16px 32px 12px`，`border-bottom:1px solid transparent` | 129 |
| `.scroll` | `flex:1 1 auto; overflow:auto; padding:4px 32px 28px` | 153 |
| `.inner` | `max-width: none`（**明确取消了 880px 上限**，注释在 154–155） | 156 |
| `.actions` | `padding:12px 32px; border-top:1px solid var(--line)`，背景 `--page` | 328 |

**没有 `position: sticky`**（全文 grep 无命中）。「顶栏/底栏不动」是靠 `.panel` 的 flex 列 + 只有 `.scroll` 可滚：顶栏与操作条在滚动容器之外（`126`、`153`、`326`）。

### 1.3 滚动容器

滚动容器唯一：`#page`（`.scroll`，`153`）。页面切面板时由 `pageEl.scrollTop = 0` 归零（`1505`）。
`aside` 本身不滚（`.shell` 已 `overflow:hidden`，`79`）；窄屏时 `.shell` 改成列、`overflow:visible`，滚动交给文档（`484-492`）。

### 1.4 断点

- `@media (max-width:720px)`：侧栏变顶栏横排、`nav` 横向滚动且隐藏滚动条、行改纵向、`.scroll` 取消内滚（`483-501`）。
- `@media (max-width:480px)`：操作条换两行、`#msg` 独占一行（`503-506`）。

---

## 2. 导航组织

### 2.1 分组的来源（**不是写死**）

`buildNav()`（`1627-1661`）：

- 导航分三段，`section(label, items)` 负责画（`1633-1647`），空段直接不画（`1634`）。
- 第一段「设置」由 `S.schema.pages` 生成：`[page:${p.id}, p.title, pageIcons[p.id] || '•']`（`1650-1651`）。页 id / 标题 / 顺序全部来自后端（`kernel/config.js` 的 PAGES，注释见 `1387-1388`）。
- 第二段「插件」由 `S.schema.plugins` 中 `!p.core` 的项生成，图标统一 `▤`，名字取 `p.name || id`（`1656-1658`）。
- 核心插件**刻意不单独成页**：它的字段都带 `ui:page`，已并入「飞书消息」页（`1653-1655`）。
- 图标映射表只有两条：`{general:'⚙', feishu:'✈'}`（`1649`）。
- 侧栏底部只显示 `S.configFile`（`1660`，样式 `121-124`）。

插件清单来自 `PLUGIN.discover()` → `CONFIG.dumpSchema(byId)`（`server.js:69-71`）；顶层 `plugins` 结构占位在出口被删掉，页面永远看不到它（`server.js:72-76`）。

### 2.2 选中态与路由

- 选中态：`aria-current="true"`（`1666`），样式 `nav button[aria-current="true"]` → 背景 `--active` + `font-weight:550`（`107`），图标同步变前景色（`111`）。
- **没有 hash / history 路由**（全文无 `location.hash`、`hashchange`、`history.*`）。当前面板只是内存变量 `active`（`586`、`1664`）。
- 首次进入固定落在第一个页面级面板：`ids[0]`，即 `page:${schema.pages[0].id}`（`1821-1826`）；保存成功后按 `load(active)` 保持当前面板（`1796`，白名单校验在 `1825`）。
- 面板切换不重读磁盘，草稿 `draft` 持续存在（`1816-1819` 注释 + `642-662`）。
- 点导航时顺手清提示：`onclick: () => { select(scope); showMsg('') }`，注释解释了为什么不放在 `select()` 里（`1641-1643`）。

### 2.3 「恢复本页默认」的位置与作用

- 位置：顶栏右侧、`.spacer` 之后（`525-526`），即页面级动作，位于 `h1` 同一行。
- 显隐：本页没有任何默认值时整颗隐藏（`1511-1512`）。
- 行为：遍历 `pageFields(active)`，只把**草稿**改成默认值，返回消息「已把本页 N 项恢复成默认值，点「保存」才写入」（`1831-1845`）。即行内不提供单项「恢复默认」按钮——`buildRow` 只在说明气泡里显示默认值文本（`885`）。

---

## 3. 配置渲染

### 3.1 字段描述的来源

全部来自后端 schema 的 `x-ui`，页面零业务词：

| schema 键 | 作用 | 行号 |
|---|---|---|
| `x-ui.page` | 把字段领到某个页面级面板（顶层与插件字段都会汇入） | `1397-1413` |
| `x-ui.group` | 卡片分组名，缺省 `'其他'` | `1436-1444`、`709-718` |
| `x-ui.widget` | 显式指定控件类型，优先级最高 | `664-667` |
| `x-ui.unit` | 单位，只写一处，由 `withUnit()` 拼进标题 | `617-625` |
| `x-ui.options` | 下拉选项 `{value,label}[]` | `850-851` |
| `x-ui.secret` | 退化密码框 | `671` |
| `x-ui.fields` / `widget:'cards'` | 数组项的卡片编辑器 | `678-681` |
| `x-ui.itemTitle` / `itemEnabled` / `itemSummary` / `itemAdd` | 卡片标题字段 / 启用字段 / 摘要胶囊 / 新增骨架 | `1017`、`1029`、`973`、`1069` |
| `spec.description` | 折进 `?` 气泡 | `885-895` |
| `spec.default` | 只用于气泡里「默认 X」，以及「恢复本页默认」 | `885`、`1836` |
| `spec.minimum` / `maximum` / `type` | 数字框 `min/max/step`（integer→step 1） | `858-862` |
| `spec.showIf{equals,notEquals}` | 条件显隐 | `698-706` |

顶层字段与插件字段**同名分组直接合并成一张卡**，卡片标题就是分组名，不标注来源（`1431-1444`）。

### 3.2 控件类型与判定顺序

`widgetOf(spec)`（`664-673`）：`x-ui.widget` 显式 → `boolean`→switch → `integer/number`→number → `enum|options`→select → `object/array`→json → `secret`→password → 其余 text。

渲染入口 `buildRow(scope,key,spec)`（`814-907`），先判 `cardsSpec` 走卡片编辑器（`816-817`）。

| 控件 | 形态 | 行号 |
|---|---|---|
| switch | `<input type=checkbox>` 包在 `.sw` 里自绘 44×24 胶囊 | `838-842`，CSS `266-279` |
| number | `input[type=number]`，宽度 120；有 `unit` 时套 `.numfield`（单位在框**内**） | `854-868`、`899-903`，CSS `218-224`、`298-312` |
| select | 自绘下拉（按钮 + `fixed` 浮层），不是原生 `<select>` | `850-853`、`742-810` |
| json（对象/数组） | `textarea` 等宽字体，行数按内容 `3..16`，整行改纵向 `.row.stacked` | `843-849`、`905-906`，CSS `254-258`、`190` |
| text / password | `input`，`text` 宽 380，值即 `title` 悬停全文 | `854-867`、`864-866`，CSS `218-223` |
| cards | 数组卡片列表 + 弹窗编辑（见 §5） | `920-1105` |
| 分段 `seg` | 仅用于「外观」卡（跟随系统/浅色/深色） | `1565-1576`，CSS `282-293` |
| 触发器组 `triggers` / 字符串列表 `list` | 只在卡片编辑弹窗内出现 | `1207-1261`、`1262-1355` |

自绘下拉有独立的一段理由与实现：浮层挂在最近的 `dialog[open]`（否则被 top layer 盖住，`773-775`）、下方放不下自动上翻（`780-783`）、滚动/resize/Esc 收起（`736-740`）、上下键在选项间移动（`798-806`）。

### 3.3 字段行布局

`.row`：`display:flex; align-items:center; gap:24px; padding:14px 18px; min-height:56px`（`185-188`），行间分隔线 `1px solid var(--line)`（`189`）。

行内三段顺序（`889-895`）：

```
[中文名（含单位）] [键名(等宽 11px 灰)] [? 气泡]        ← .rowlabel flex:1 1 auto
                                        [控件]          ← .rowctl flex:0 0 auto, gap 8
```

- 中文名 `13.5px`（`192`）；键名 `ui-monospace` `11px` `--muted`（`209-212`）。
- `?` 气泡是 CSS `content: attr(data-tip)` 绝对定位，`max-width:300px`，`opacity .12s` 过渡（`193-208`）；顶栏那颗粒子同形但 `max-width:380px`（`134-150`）。
- `.row.stacked`（json 行）改纵向，控件占满宽度（`190`、`214`）。

### 3.4 分组标题

`section.group > h2`：`font-size:16px; font-weight:600; margin:0 0 10px`（`178-180`），组间距 `margin:22px 0 0`（`177`）。
卡片 `.card`：`background: var(--page)` + `1px solid var(--line-strong)` + `border-radius:12px`（`181-184`）——**标题在卡片外**，卡片是一组行。

### 3.5 必填与校验提示

- 页面**不渲染 `required` 星号**；`required` 只在卡片编辑器的 `list` 类型里被当「这一行有没有内容」的判据（`1215-1217`），不用于视觉标记。
- 提交前只做形状检查 `payload()`（`1675-1700`）：对象/数组类的文本尝试 `JSON.parse`（失败 → 「k 的 JSON 写错了」），数字类文本转 `Number`（空或非有限 → 「k 不是数字」）。错误以分号拼接显示在底部 `#msg`（`1747`、`1766`）。
- 真正语义校验在后端：`/api/preview`、`/api/save` 都跑 `CONFIG.resolveAll`（与桥接启动同一套，`server.js:218-229`），错误/警告随响应返回，页面渲染成弹窗顶部的两个 `<ul>`（`.charset.errs` / `.charset.warns`，`1707-1714`，CSS `358-360`）。
- 页面级阻断提示走顶部 `.banner`：`S.parseError` 或 `S.errors` 非空时显示红色横幅「config.json 不是合法 JSON…先手工修好，页面才允许保存」（`1465-1470`），正常时显示灰条「配置在桥接启动时读取一次。要让改动生效，点底部的「保存并重启」」（`1473-1478`）。
- 只读保护：`S.writable === false` 时三个动作按钮全禁用（`1507-1509`），`writable: !parseError`（`server.js:123`）。

---

## 4. 保存与生效

### 4.1 三个动作的分派

按钮在 `.actions`（`529-534`），位置：主按钮「保存并重启」在最左，其次「保存」，「只看改动」最后，`#msg` 用 `margin-left:auto` 靠右（`331`）。
事件绑定一行三条（`1847-1849`）：

| 按钮 | 调用 | 效果 |
|---|---|---|
| 只看改动 | `preview(false, false)` | 弹窗标题「改动预览（不写入）」，`dlgApply` 隐藏 |
| 保存 | `preview(true, false)` | 标题「确认写入 config.json」，确认按钮「确认写入」 |
| 保存并重启 | `preview(true, true)` | 标题「确认写入并重启桥接」，确认按钮「写入并重启」 |

**三个动作都先走同一个预览弹窗**，没有「直接写」的路径。

### 4.2 预览与写入的接口

`preview(allowApply, wantRestart)`（`1744-1762`）：

1. `payload()` 取草稿做形状检查（`1746`）；
2. `POST /api/preview`（`1750`），服务端只算不写（`server.js:364-371`）；
3. `renderDiff(r, allowApply && r.errors.length === 0)` 填弹窗（`1751`）；有错时确认按钮强制隐藏（`1738`）。

`apply()`（`1764-1803`）：`POST /api/save`（带 `restart: wantRestart`，`1771`）→ 成功后 `dlg.close()` → 拼提示语 → `load(active)` 重读盘（`1796`）。

服务端 `/api/save`（`server.js:373-404`）顺序固定：

1. `plan(body)` 校验 + 算 diff；`!r.ok` 直接返回错误，**不写盘**（`376-377`）；
2. `diff` 为空 → `{ok:true, changed:false}`，不写（`378`）；
3. 写前把现有文件 `copyFileSync` 成 `config.json.bridge-bak`（`380-388`）；
4. `LIB.writeConfig(r.next)` + 记日志「配置页写入 …（N 处改动）」（`389-390`）；
5. **写完之后**才判断 `body.restart` 并 `await RESTART.restartBridge()`（`392-400`）；
6. 返回 `{ok,changed,diff,backup,restart}`（`401-403`）。

### 4.3 写哪个文件、写什么内容

- 文件：`LIB.CONFIG_FILE`（`server.js:88`、`390`），本页只显示路径不显示内容（`1660`）。
- 内容构造 `applyValues(values, raw, byId)`（`server.js:142-176`）：
  - 以磁盘原始文件为底深拷贝，只动认识的键；
  - `same(next[k], v)` 相等 → 原样保留（**没动过的默认值不会被删**，理由见 `138-141`）；
  - 只对本次真改动过的项：`same(v, spec.default)` → `delete`，否则写入；
  - `_` 前缀的说明字段永不写回（`server.js:64-66`）；
  - 结果为空时删掉整个 `plugins` 对象（`171-173`）。
- diff：`flatten` 把配置摊成 `a.b.c`，空对象/空数组当叶子（`server.js:178-187`），`diffOf` 按键排序后逐项比（`server.js:189-201`）。

### 4.4 改动预览怎么算、长什么样

- 数据即 `plan.diff = [{path, from, to}]` + `plan.content`（完整新 JSON 文本，`server.js:225-228`）。
- 渲染 `renderDiff`（`1704-1739`）：错误/警告 `<ul>` → 无改动时只写「没有要改的内容」并可折叠展示 content → 有改动时 `table.diff` 三列「配置项 / 现在 / 改后」（`1723-1731`）。
- 值格式化 `fmt`（`683-690`）：空字符串写「空」，对象 JSON 超过 48 字符截断加 `…`；`from===null` 显示「未设置」，`to===null` 显示「删除（用默认值）」（`1725-1726`）。
- 表格下方固定一句「改回默认值的项不会写进 config.json（写下来只会让文件越变越长）。下面是将要写出的完整内容。」（`1732-1735`），再跟 `pre.content`（`1736`，CSS `372-376`，`max-height:26vh`）。

### 4.5 重启怎么触发

`RESTART.restartBridge()`（`restart.js:104-147`）：

1. `configProblem()` 先按磁盘配置 `resolveAll` 预检，有错直接返回「配置有错，重启后会起不来：…」（`88-101`、`105-106`）；
2. 读 `data/bridge.pid` 单实例锁（`33-35`），`platform.pidAlive` 判活（`37-44`）；
3. 在跑则 `SIGTERM` 并 `waitGone(10s)`；10 秒没退就**放弃重启**并报错「两个实例抢同一个飞书长连接，消息会随机漏」（`115-125`）；
4. 清理残留锁（`129-131`），`spawn(process.execPath,['kernel/index.js'], {detached:true,stdio:'ignore',windowsHide:true}).unref()`（`75-85`）；
5. `waitUp(20s)` 要求 pid 变化且存活（不能只看锁文件存在，`55-65`），拿到新 pid 才算成功（`139-146`）。

页面侧对重启结果的三种文案（`1787-1795`）：

- 成功：`已写入 N 处改动，旧文件已备份，桥接已重启（pid X）`，色 `--accent`；
- 失败：`配置已保存，但重启没成功：…`，色 `--err`（注释明确「否则用户会以为改动丢了」，`1792`）；
- 无改动但要求重启：允许（「有人只是想把卡住的桥接拉起来」，`1780-1782`）；无改动且不重启：`内容与磁盘上一致，没有写入。`（`1782`）。

另：页面每 5 分钟 `fetch('/ping')` 保活（`1859-1861`），服务端 `/ping` 返回 204（`server.js:313-316`）；服务端 15 分钟无访问自动退出（`setup/config-ui.js:40,107-111`），令牌来自启动地址 `?t=xxx`（`page.html:560-563`，`setup/config-ui.js:56,77`）。

---

## 5. 卡片型配置（数组配置的通用编辑器）

入口判定只看 schema：`x-ui.widget === 'cards' && x-ui.fields`（`678-681`）；注释声明「加一种新的数组型配置时不必改这个页面，只要在 schema 里写 ui:fields」（`675-677`、`909-914`）。

### 5.1 列表怎么画

`buildCardsRow`（`920-1105`），容器 `.pols`（`926`，**该类无 CSS 规则**，只作 DOM 标识与 `data-cards` 自测标记 `1103`）。它直接挂在分组卡片里，不再套第二层标题（`924-925`）。

单条卡（`1016-1067`）：

```
div.pol[.poloff]                                  ← 关闭态 .poloff 让 .polmain 变 0.5 透明(383)
 └─ div.polrow                                    ← padding 14px 18px, gap 14, 顶部对齐(393)
    ├─ div.polmain
    │   ├─ div.polname: [⠿ 把手][序号 idx][标题]
    │   └─ div.polwhen: [chip…]                   ← 摘要胶囊行(400-409)
    └─ div.polacts: [启用开关?][编辑][✕]
```

- 序号 `.idx`：11px、边框、`border-radius:5px`、`line-height:16px`（`396-399`），值是 `String(i+1)`（`1028`）。
- 标题取 `item[ui.itemTitle || 'name']`，空则「（未命名）」（`1029`）。
- 操作区只有三个控件：`ui.itemEnabled` 存在时给开关（`1033`）、`编辑` 小按钮（`1034-1035`）、图标删除 `✕`（`1036`；`iconDelete` 定义 `1109-1114`，理由「一排中文按钮会把行挤满」`1107-1108`）。
- 空态（`1009-1013`）：一行 `还没有任何一条` + 灰字说明「加一条之后，满足条件时就会按它自动回复。」——**业务文案写死在此**。
- 列表末尾固定 `.polfoot`（`417`、`1070-1079`）：`＋ 新增一条` + 灰字「从上往下，先命中的那条生效。」；`spec.description` 跟在最后并随重绘重加（`1082-1084`，`polnote` CSS `408`）。

**摘要胶囊的拼法**（`970-1003`）：

1. 遍历 `ui.itemSummary` 中**没有 `from`** 的项：字段带 `showIf` 且不成立就跳过（`977`）→ `summarise` 出文本 → 全部用 ` · ` 拼成**一颗** `chip.when`（`981-982`）。
2. 再按 `itemSummary` 里出现过的 `from` 分组（`983-1001`）：对 `item[from]` 数组的**每个元素**各拼一颗普通 `chip`（`999`），元素内部字段的 `showIf` 同样生效（`995`）。
3. `summarise` 三种形态（`951-968`）：`kind:'list'` 把数组（或单字符串）映射成 `「x」` 串联，可带 `prefix`、空值用 `empty`；`kind:'text'` 可直接 `prefix+value+suffix`，并支持 `hideZero`（等于 0 就当没设，不印出来）；其余走枚举 `labelOf`。
4. 视觉：`.chip` 11.5px / `border-radius:999px` / 灰底灰字（`401-405`）；`.chip.when` 换 `--active` 底 + 前景字（`406`）——即「条件摘要」比「单条件」更醒目。

### 5.2 拖拽排序

- 把手 `.grip`：`⠿`，`draggable=true`，只有它能起拖（注释：免得点编辑/开关/删除时手抖改顺序，`1019-1022`，CSS `387-392`）。
- `dragstart` 记 `dragIndex`、`effectAllowed='move'`、`setData('text/plain', …)`（Firefox 不设不启动）、整条 `.dragging` 变淡（`1040-1045`，CSS `385`）。
- `dragover` 必须 `preventDefault()` 才允许放下，落点加 `.dropzone`（内阴影 `inset 0 2px 0 var(--accent)`，`386`、`1050-1054`）；`dragleave` / `drop` 清标记。
- 放下后 `next.splice(i,0,next.splice(from,1)[0])` 重写数组 → `write()` → `draw()` 全量重画（序号随之更新，`1056-1065`、`1039`）。
- 顺序语义写进 UI：`.polfoot` 的灰字「从上往下，先命中的那条生效。」（`1079`）。

### 5.3 单项启用开关

`buildToggle(item,i)`（`1088-1098`）：与编辑弹窗里的同名开关是同一个字段值；只改这一项并 `write()` 整表（`1091-1095`）。样式复用 `.sw`（44×24），位置在 `.polacts` 最左（`1033`）。

### 5.4 编辑弹窗的字段与布局

`openItemDialog(scope,key,spec,index,write)`（`1119-1170`），弹窗是 `dialog#pol-dlg.polform`，宽度 `min(760px,94vw)`（`419`）。

- 标题：`index === null ? '新增一条' : '编辑这一条'`（`1125`）——注意实际新增走的是「先落骨架再打开编辑」（`1073-1077`），因此该分支在本页不会出现。
- 表单 `.frm`：纵向 `gap:14px`（`420`）；字段 `.fld`：纵向 `gap:6px`（`421`），标签 `12.5px` 灰、`b` 前景色（`425-426`）。
- 一次渲染全部字段，**用 `showIf` 控制 `hidden` 而不是重建 DOM**（注释：重建会让光标跳走，`1131-1132`）；任意 `input/change` 都在表单层统一 `syncVis`（`1150-1153`）。
- `.fld[hidden]{display:none}` 是显式补的规则，因为 `.fld` 自己声明了 `display:flex`，会压掉浏览器默认的 `[hidden]`（`422-424`）。
- 提交 `collect()`（`1156-1168`）：先原样带回**弹窗里没声明的字段**（如「启用」，`1158-1160`），再写入声明字段，且**被 `showIf` 藏起来的字段不写进配置**（`1162-1164`）。
- 确定/取消：`pol-ok` 替换或 append 后 `st.write(list)`（`1376-1385`）。

字段控件工厂 `buildFieldInput(name,f,cur,wrap)`（`1175-1370`，形态注释 `1172-1174`）：

| `f.type` | 控件 | 行号 |
|---|---|---|
| `switch` | `.sw` + 标签同一行 `rowline` | `1181-1185` |
| `select` | 自绘下拉，`get` 返回原值 | `1186-1190` |
| `number` | `input[type=number] step=1`，可带 `f.suffix`（如「秒」）排在同一行 | `1191-1199` |
| `textarea` | `rows=3`，支持 `placeholder` | `1200-1206` |
| `list` | 一组行；无 `item` 时一行一个字符串，有 `item` 时一行是几个子字段 | `1207-1261` |
| `triggers` | 一组子对象，每个条件一张 `.tcard` 小卡 | `1262-1355` |
| 其它 | `input[type=text]` | `1356-1363` |

- `list` 的「再加一条」固定在最底下（按钮和行分两层容器，否则删行后新行会跑到按钮后面，`1211-1213`）；空行过滤用 `itemSpec` 里标 `required` 的子字段当「这一行有没有内容」的判据（`1215-1217`、`1256-1261`）。
- `triggers`：每张 `.tcard` 头部是「条件 N」+ 图标删除，删除后 `renumber()` 重排序号（`1268-1273`、`1331-1335`，CSS `477-480`）；子表单自带 `showIf` 同步（`1314-1329`），收集时跳过 `hidden` 行（`1336-1343`）。

### 5.5 条件胶囊 / 并排字段（`.inline` 分组）

在卡片编辑弹窗的 `triggers` 子表单里，声明了**同一个 `inline` 值**的字段并成一行（这是 schema 说的，页面不认识具体配对，`1280-1282`）：

- 整组一个容器 `.fld-inline-group`，只有**一行一个标题**（取组内第一个有 `title` 的字段，`1284-1287`、`1302-1306`）；组内每个控件的 `title` 被清空（`1287`）。
- 布局：`label` 在上，`.rowline` 横排；首个子字段 `flex:0 0 220px`（下拉固定宽），其余 `flex:1 1 auto`（文本吃剩余宽度）——CSS `443-449`，并显式把 `.selbtn` 的 `min-width` 归零以免箭头被切（`438-439`）。
- 整行隐藏的判定：组内**可见**子字段为 0 才隐藏整行（`1320-1325`），注释解释了「组里藏着的字段高度会塌一块」。
- 单行子字段（`.condrow` / `.condcell`，`432-440`）：首格固定 150px 装下拉，其余吃剩余宽度；`.condrow` 末尾永远跟一个图标删除（`1242`）。

---

## 6. 主题

### 6.1 变量与选择器

- 亮色：`:root` 定义 14 个变量（`17-32`）——`--page/--side/--fg/--muted/--line/--line-strong/--hover/--active/--field/--accent/--accent-soft/--err/--warn/--code`。
- 跟随系统：`@media (prefers-color-scheme: dark)` 内用 `:root:not([data-theme="light"])` 覆盖同一批变量（`33-50`）——**手动选浅色时媒体查询不生效**。
- 手动深色：`:root[data-theme="dark"]` 再覆盖一次（`52-67`），值与媒体查询里完全一致（两处维护，没有抽成共用层）。
- 暗色主色提亮：`--accent` `#f26522 → #f4793a`，`--accent-soft` 透明度 `.1 → .16`（`27-28`、`44-45`）。
- 少量地方用 `color-mix(in srgb, var(--line-strong) 60%, var(--fg))` 算 hover 边框（`233`）、错误色 32%/8% 混出横幅底色（`320-323`、`416`、`474`）。

### 6.2 切换与持久化

- 三档：`auto / light / dark`（`1526-1530`），中文标签「跟随系统 / 浅色 / 深色」。
- `currentTheme()` 读 `localStorage`，异常回落 `'auto'`（`1532-1534`）；键名 `'fbc-theme'`（`1525`）。
- `applyTheme(v)`：`light|dark` 写 `documentElement.dataset.theme`，`auto` 直接 `delete` 让媒体查询接管（**注释即实现说明**，`1537-1539`）；同时写回 localStorage（`1540`）。
- **不写进 config.json**：理由是本机浏览器偏好与桥接运行无关，写进配置会让换台机器的人莫名变成深色（`1522-1524`）。气泡里也直说「只影响这个浏览器，存在本地，不会写进 config.json。」（`1584-1586`）。
- 启动顺序：先 `applyTheme` 再渲染，避免浅色闪一下（`1853-1854`）。
- 切换入口只有一处：第一页末尾「外观」卡里的分段选择器（seg，`aria-pressed` 驱动选中态，`1565-1576`；CSS `282-293`），切换时手动重置同组按钮的 `aria-pressed`（`1570-1573`）。
- 同一套本地持久化还用于侧栏收起：键 `'fbc-side-rail'`（`1543`），`applySide` 同步箭头方向与 `aria-expanded`（`1547-1557`）。

---

## 7. 组件清单

### 7.1 类名与视觉形态

| 类名（含状态） | 视觉形态 | 行号 | 建议 |
|---|---|---|---|
| `.shell` / `.panel` / `.scroll` / `.inner` | 左栏 + 右列（顶栏/滚动区/底栏） | `79`、`126`、`153`、`156` | **照搬**：定高 + 单一滚动容器的三件套 |
| `aside` + `aside.rail` | 208px ↔ 64px 图标栏，`.16s ease` | `81-86`、`159-167` | **照搬**结构；宽度 208 偏窄，lingcub 有中文插件名可放大 |
| `.brand` / `.navsect` / `nav button` / `.sidefoot` | 侧栏标题 / 分段标签 11.5px / 菜单行 8px 10px、圆角 8 / 底部路径 | `87-96`、`117-120`、`101-107`、`121-124` | **照搬**（含「图标列 20px 对齐」的注释推算，`114-116`） |
| `nav button[aria-current=true]` | `--active` 底 + 550 字重 + 图标变前景 | `107`、`111` | **照搬**：用 `aria-current` 而不是自定义 class |
| `.topbar` / `h1` / `.topq` | 17px/650 标题 + 右侧问号气泡（`max-width:380px`） | `127-151` | **照搬** |
| `button.btn` / `.btn.primary` / `.btn:disabled` | 边框按钮 / 主色实心 / 0.5 透明禁用 | `334-343` | **照搬** |
| `#msg`（`.err`/`.ok`） | 底部操作条右侧一行文案，`margin-left:auto` | `331-333`、`610-613` | **照搬**位置；**建议加**：单条文案不够，lingcub 可留 toast/多行 |
| `.banner`（`.warn`/`.err`） | 圆角 9 提示条，错误/警告用 `color-mix` 淡底 | `315-323` | **照搬** |
| `.group > h2` + `.card` | 卡外标题 16/600 + 12px 圆角卡 | `177-184` | **照搬** |
| `.row` / `.row.stacked` / `.rowlabel` / `.rowctl` | 56px 最小高度、14x18 内距、24px 列间距、行间 1px 线 | `185-215` | **照搬**：设置行模板 |
| `.q` / `.row .key` | 14px 问号气泡 / 11px 等宽键名 | `193-212` | **照搬**：说明不占版面 + 键名可对配置文件 |
| `.sw` | 44×24 胶囊开关，20px 白钮，选中主色 | `266-279` | **照搬** |
| `.seg` / `.seg2` | 灰底分段，2px 内距，选中白底+阴影 | `282-293`、`456-464` | **照搬** `.seg`；`.seg2` **不建议**（全文件无使用，仅 CSS） |
| `.numfield` + `.unit` | 176px 框内单位 | `298-312`、`899-903` | **照搬**：单位进框内解决一列数字对不齐 |
| `.selbtn` / `.selpanel` / `.selopt(.on)` | 自绘下拉：按钮像输入框、7px 小方块箭头、固定浮层 280px 高、选中主色 | `226-252`、`742-810` | **不建议照搬**：CSS 27 行 + JS 69 行 + 3 行全局监听（`736-740`），含定位/翻转/滚动收起/键盘；桌面上用原生 select 或组件库即可（原作者动机是 Windows 原生下拉观感，见 `724-727`） |
| `input/textarea` + focus 环 | 8px 圆角、`0 0 0 3px var(--accent-soft)` | `218-263` | **照搬** |
| `dialog` / `::backdrop` / `.dlghead/body/foot` | 14px 圆角、`min(700px,92vw)`、`max-height:84vh`、遮罩 `rgba(20,20,20,.42)` | `346-357` | **照搬**尺寸与三段结构（原生 `showModal`） |
| `dialog.polform` | 表单弹窗 `min(760px,94vw)` | `419` | **照搬**：预览/表单两种宽度的分工 |
| `.charset`（`.errs`/`.warns`） | 弹窗顶部错误/警告 `<ul>` | `358-360`、`1707-1714` | **照搬** |
| `table.diff` | 三列 12.5px 等宽表，旧值红、新值主色 | `361-371`、`1723-1731` | **照搬** |
| `pre.content` | 等宽完整内容预览，`max-height:26vh` | `372-376` | **照搬** |
| `.note` / `.hint` | 12px 灰说明 | `377`、`454` | **照搬** |
| `.pol` / `.poloff` / `.dragging` / `.dropzone` | 卡片行；关闭态 0.5 透明；拖起 0.45 透明；落点顶部 2px 主色内阴影 | `380-393` | **照搬**：无依赖的拖拽视觉 |
| `.grip` / `.idx` | `⠿` 抓取把手 / 11px 序号徽标 | `387-399` | **照搬** |
| `.polname` / `.polwhen` / `.chip(.when)` | 14/550 标题 / 胶囊行 / 999px 胶囊（条件摘要更醒目） | `395-409` | **照搬** |
| `.polacts` / `.polfoot` | 右侧操作组 / 底部「＋ 新增一条 + 灰提示」 | `410-417` | **照搬** |
| `button.mini`（`.danger`）/ `button.iconbtn`（`.danger`） | 12.5px 小按钮 / 28×28 图标按钮，删除用 `✕` | `411-416`、`468-474` | **照搬**：删除一律图标 + `title/aria-label` |
| `.tcard` / `.tcardhead` / `.tno` | 子对象小卡（`--side` 底、10px 圆角、10/12 内距） | `477-480` | **照搬** |
| `.fld` / `.frm` / `.fld[hidden]` | 表单纵向 14px 间距、字段 6px 间距 | `420-427` | **照搬**（含 `[hidden]` 覆盖那一条，`422-424`） |
| `.fld-inline-group` / `.condrow` / `.condcell` | 并排字段一行一个标题；首格 220px / 150px 固定 | `432-453` | **照搬**规则，数值按 lingcub 表单宽度重算 |
| `.loading` | 居中灰字，`padding:60px 0` | `378`、`528`、`1811-1813` | **照搬** |
| `.rowctltop` | CSS 有（`215`）但 JS **未使用** | `215` | **不照搬** |
| `.sectlabel` / `.cnt` / `.seg2` | CSS 有、JS 不产出 | `97-99`、`113`、`456-464` | **不照搬**（死代码） |
| `.pols` / `.stat` | JS 在用（`926`、`1598`）但**无 CSS 规则** | `926`、`1598` | **留意**：状态值当前是裸文本，无对齐样式 |

### 7.2 不建议照搬的非样式部分

1. **单文件 82KB 内联 CSS+JS**（`14-1863`）：决策是「AI 装出来的本机工具，引 CDN 会在离线/内网变成空白页」（`15-16`）。lingcub 是构建链齐全的桌面面板，应拆组件，这条约束不适用。
2. **全量重绘**：`select()` → `renderPanel()` 每次 `pageEl.textContent=''` 重建整页（`1462`），随后只把滚动位置归零（`1505`，全文仅此一处 `scrollTop`）；卡片列表 `draw()` 也整表重建（`1005-1006`）。配置项/卡片多时有重建成本，卡片内编辑一次即全表重画、不保留局部滚动位置。
3. **无 URL 路由**：刷新即回第一页（`1821-1826`）。桌面面板若要深链/恢复上次页，需自行加。
4. **业务文案写死在通用编辑器里**：空态「加一条之后，满足条件时就会按它自动回复。」（`1013`）、页脚「从上往下，先命中的那条生效。」（`1079`）——与「页面里没有业务词」的自述（`911-914`）不一致；移植时按 schema/配置项类型给文案。
5. **字段级校验缺失**：只有提交时的 JSON/数字形状检查（`1675-1700`），没有行内红框/必填星号；语义错误全靠后端 `resolveAll` 回吐成弹窗列表（`server.js:219-222`）。
6. **`?` 气泡用 CSS `content:attr()`**（`141-150`、`199-208`）：读屏与键盘靠 `aria-label`/`tabindex` 兜（`571-576`），移植时优先真 tooltip 组件。

---

## 8. 可直接复用的口径

### 8.1 字体

```
font: 14px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
      "Hiragino Sans GB", "Microsoft YaHei", sans-serif;      /* page.html:72-73 */
font-family: ui-monospace, SFMono-Regular, Consolas, monospace;  /* 键名/JSON/表格:210-211,256,363 */
-webkit-font-smoothing: antialiased;                              /* 74 */
```

字号阶梯（实测取值，来自各处声明）：

| 用途 | 字号 / 字重 | 行号 |
|---|---|---|
| 顶栏标题 `h1` | 17px / 650 / `letter-spacing:.01em` | `131` |
| 分组标题 `h2` | 16px / 600 / `.01em` | `179` |
| 卡片标题 `.polname` | 14px / 550 | `395` |
| 品牌名 | 14px / 650 | `89` |
| 正文 / 设置行标签 / 按钮 / 输入框 | 13.5px | `72`、`192`、`336`、`220` |
| 下拉选项 | 13px | `248` |
| 说明 / 横幅 / 消息 / 标签 / 错误列表 / 小按钮 / 表格 / 内容预览 | 12.5px | `316`、`331`、`358`、`413`、`425`、`465`、`363`、`375` |
| 单位 / 提示 / 备注 | 11–12px | `311`、`454`、`377` |
| 侧栏分段标签 `.navsect` / `.sectlabel` | 11.5px / `.06em`（后者无使用） | `118`、`98` |
| 键名 `.key` / 计数 `.cnt` | 11px（`.cnt` 无使用） | `211`、`113` |
| 胶囊 `.chip` | 11.5px / 行高 18px | `402` |
| 序号 `.idx` | 11px / 行高 16px | `397-398` |
| 问号 `.q` / `.topq` | 10px / 10.5px | `196`、`137` |

### 8.2 间距

| 位置 | 值 | 行号 |
|---|---|---|
| 侧栏内距 | `14px 0 10px` | `85` |
| 品牌行 | `6px 10px 16px 14px`（收起后 `6px 0 10px`） | `89`、`161` |
| 导航容器 | `0 10px`，`gap:2px`；菜单项 `8px 10px` | `100`、`103` |
| 分段标签 | `14px 10px 5px` | `119` |
| 顶栏 | `16px 32px 12px`，`gap:10px` | `129`、`128` |
| 滚动区 | `4px 32px 28px` | `153` |
| 分组 | `margin:22px 0 0`，标题下 `10px` | `177`、`179` |
| 设置行 | `padding:14px 18px`，`gap:24px`，`min-height:56px` | `186-188` |
| 卡片行 `.polrow` | `padding:14px 18px`，`gap:14px` | `393` |
| 卡片页脚 | `padding:14px 18px`；说明 `0 18px 12px` | `417`、`408` |
| 弹窗头/身/脚 | `16px 20px 12px` / `0 20px 16px` / `12px 20px` | `352-357` |
| 表单 | `.frm` `gap:14px`，`.fld` `gap:6px` | `420-421` |
| 子卡 `.tcard` | `padding:10px 12px`，卡间 `margin-top:8px` | `477-478` |
| 操作条 | `padding:12px 32px`，`gap:10px` | `327-328` |
| 提示条 | `padding:9px 12px` | `316` |
| 胶囊 | `padding:1px 8px` | `402` |

### 8.3 圆角

| 元素 | 半径 | 行号 |
|---|---|---|
| 卡片 `.card` | 12px | `183` |
| 弹窗 `dialog` | 14px | `347` |
| 下拉浮层 / 子卡 `.tcard` | 10px / 10px | `243`、`477` |
| 提示条 `.banner` | 9px | `316` |
| 输入框 / 下拉按钮 / 按钮 / 分段外壳 / 菜单项 | 8px | `220`、`230`、`336`、`283`、`103` |
| 分段内钮 / `.mini` / `.iconbtn` / `.icobtn` / 气泡 | 6px / 7px / 7px / 7px / 7px | `287`、`413`、`470`、`171`、`146` |
| 序号徽标 `.idx` | 5px | `398` |
| 开关/胶囊 | 999px | `269`、`403` |

### 8.4 阴影与动效

| 项 | 值 | 行号 |
|---|---|---|
| 下拉项选中 | 无阴影（主色淡底） | `252` |
| 分段选中 | `0 1px 2px rgba(0,0,0,.1)` | `292`、`463` |
| 开关钮 | `0 1px 2px rgba(0,0,0,.22)` | `274` |
| 气泡 | `0 4px 14px rgba(0,0,0,.16)` | `148`、`206` |
| 下拉浮层 | `0 12px 32px rgba(0,0,0,.16)` | `244` |
| 弹窗 | `0 20px 60px rgba(0,0,0,.24)`，遮罩 `rgba(20,20,20,.42)` | `349`、`351` |
| 焦点环 | `0 0 0 3px var(--accent-soft)` | `261`、`279`、`304` |
| 侧栏收起 | `width .16s ease, flex-basis .16s ease` | `84` |
| 输入/下拉描边 | `border-color .12s, box-shadow .12s` | `221`、`231` |
| 开关 | `background .16s` / `transform .16s` | `270`、`275` |
| 气泡淡入 | `opacity .12s` | `147`、`205` |
| 拖拽 | 起拖 `opacity .45`，落点 `inset 0 2px 0 var(--accent)`（无过渡） | `385-386` |

### 8.5 调色板（亮/暗成对）

| 变量 | 亮 | 暗 | 行号 |
|---|---|---|---|
| `--page` | `#ffffff` | `#17171a` | `18`、`35` |
| `--side` | `#fbfbfa` | `#131316` | `19`、`36` |
| `--fg` | `#1b1b19` | `#e9e9e5` | `20`、`37` |
| `--muted` | `#8a8a85` | `#8e8e88` | `21`、`38` |
| `--line` | `#ececeb` | `#26262b` | `22`、`39` |
| `--line-strong` | `#e2e2e0` | `#2e2e34` | `23`、`40` |
| `--hover` | `#f4f4f2` | `#202026` | `24`、`41` |
| `--active` | `#ececea` | `#2a2a31` | `25`、`42` |
| `--field` | `#ffffff` | `#1d1d22` | `26`、`43` |
| `--accent` | `#f26522` | `#f4793a` | `27`、`44` |
| `--accent-soft` | `rgba(242,101,34,.1)` | `rgba(244,121,58,.16)` | `28`、`45` |
| `--err` | `#c0392b` | `#e8796b` | `29`、`46` |
| `--warn` | `#96690b` | `#dcae55` | `30`、`47` |
| `--code` | `#f7f7f5` | `#1c1c21` | `31`、`48` |

品牌色另有 manifest：`theme_color:'#e8783a'`、`background_color:'#ffffff'`（`server.js:53-54`）——与 `--accent` 略有差异，属事实差异，不是笔误可推定。

### 8.6 交互口径（可直接当验收点）

- 每次输入即写草稿并提示「有未保存的改动」`markDirty()`（`720`、`875-882`）。
- 切面板不丢草稿（`587-589`）；保存成功后才用磁盘值重置草稿（`1816-1818`）。
- 「值没变就不写草稿」，避免把没动过的项标成改动（`656-662`）。
- 数字框留空 = 不改（`877`）。
- 删除一律图标按钮 + `title`/`aria-label`；中文文字按钮只留给主/次动作（`1107-1114`、`467-474`）。
- 只读项（外观/运行状态）不参与保存：外观写 localStorage（`1522-1524`），状态只渲染（`1591-1624`，`buildStatusCard` 的 `row()` 定义 `1594-1598`）。
- 状态卡只挂在第一页末尾（`1488-1492`），文案由 `system.js` 提供：桥接进程「运行中（pid X）/没在运行」（`system.js:40-53`）、自启「已启用（kind）/未启用/本平台不支持」（`system.js:24-37`）、数据目录体积与图片日期目录（`system.js:74-94`、`page.html:1604-1608`）。
