# 20261201-dec27lee-VBLPM7RN 一键打开桌面面板

- **任务 ID**：20261201-dec27lee-VBLPM7RN
- **任务名**：一键打开桌面面板
- **创建人**：Dec27-Lee
- **创建时间**：2026-12-01 09:10:00
- **最后更新人**：Dec27-Lee
- **更新时间**：2026-12-01 09:10:00
- **相关材料**：
  - [任务索引](../INDEX.md)
  - [桌面窗口与三端](../../runtime/sessions-and-windows.md)
  - [既有三端入口任务](../../202611/20261103-dec27lee-HBH6G64F-桌面窗口与三端.md)

## 1. 需求描述

负责人反馈：桌面端没有「点一下直接拉起来」的入口，感觉必须依赖本地服务。

事实核对（实测，非推测）：

- 开始菜单、桌面没有任何 lingcub 快捷方式（`Get-ChildItem … -Filter *.lnk` 全量清单里没有）。
- `scripts/install-autostart.mjs` 装的自启跑的是 `run` 常驻（业务内核），不是面板。
- 三端入口 `scripts/launch-ui.mjs` 起服务时传的是 `ui --no-open`——它自己从不打开窗口，
  只往 stderr 打一行 URL；双击 `lingcub-ui.cmd` 还会闪一个控制台黑窗口。

结论：面板本身不需要「先手动起服务再手输 URL」，但**缺一个能双击的入口**。

## 技术设计

保持「不自建 Electron」的既定路线（本机 HTTP + 浏览器独立窗口），补齐入口链：

| 环节 | 组件 | 职责 |
| --- | --- | --- |
| 快捷方式 | `scripts/install-app-shortcuts.mjs` | 写桌面 + 开始菜单；Windows 指向 `lingcub-ui.vbs`（不是 `.cmd`，避免控制台闪窗） |
| 无控制台拉起 | `lingcub-ui.vbs` | wscript 窗口样式 0 → `launch-ui.mjs` |
| 起服务 / 复用 | `scripts/launch-ui.mjs` | 有实例就复用，没有就 detached 起 `ui --no-open` 并轮询 `/healthz`（最多 15s） |
| 开窗口 | `src/desktop/open-window.ts` | Chrome → Edge → 系统默认；`--app=<url>` + `--window-size=1280,860` |

设计约束：

- 开窗逻辑必须**单点**：面板服务（`ui`）与入口脚本共用 `open-window.ts`。两份实现早晚跑偏，
  本次问题正是「入口只起服务不开窗」。
- 开窗必须 `await`，且以 `spawn` 事件为准——spawn 调用返回 ≠ 窗口起来。
- 路径按**目标平台**拼：在 Windows 上生成 Linux/macOS 规格时，`path.join` 会产出反斜杠废路径。
- 桌面目录向系统要（`[Environment]::GetFolderPath('Desktop')`），不硬编码 `~/Desktop`：
  本机桌面被重定向到 `E:\Users_E\桌面`。

## 实施计划

### 第 1 轮（2026-12-01）：入口链

1. 抽出 `src/desktop/open-window.ts`：`browserCandidates` / `appWindowArgs` / `planWindow` /
   `openAppWindow`；`server.ts` 删掉内联实现改为引用。
2. `scripts/launch-ui.mjs` 两处分支都开窗并 `await`。
3. 新增 `lingcub-ui.vbs`、`scripts/install-app-shortcuts.mjs`（预演 + `--apply` + `--uninstall`）。
4. 用面板自己的品牌样式渲染 512px PNG 再转多尺寸 `lingcub-ui.ico`，快捷方式不再空白图标。
5. 真机装好快捷方式、双击验证。

验证记录：

- `pnpm build` 绿；`pnpm test` **783/783 绿**；`node tests/scripts/run-suite.mjs --check` 139 场景 / 137 文件登记完整。
- 新增用例：`tests/specs/desktop/open-window.test.ts`（7 条，`DESK-UNIT-010`）、
  `tests/specs/ops/app-shortcuts.test.ts`（5 条，`OPS-UNIT-006`）。
- 真机端到端：双击桌面「幺幺零 Lingcub」→ 面板进程起来（pid 47216）→ Chrome 出现窗口
  `MainWindowTitle = 幺幺零 · Lingcub`；再点一次复用同一 URL、同一 pid，不堆第二个服务。
- 变异反证：把 `shortcutSpecs` 的 Linux 分支改回 `join`（当前平台拼接）→
  「Linux 写 .desktop」用例红；把 `openAppWindow` 改回 spawn 当场 `done(true)` →
  「浏览器不存在时只报告失败」用例红。两处还原后全绿。

踩到并修掉的坑（均已在上面的用例里钉住）：

| 现象 | 根因 | 判据 |
| --- | --- | --- |
| 服务起来了但没窗口 | `openAppWindow` 是 fire-and-forget，入口脚本退进程把 spawn 掐掉 | 「子进程要 detached」用例 + 真机复验 |
| `--app` 窗口进程 grep 不到 | Chrome 单实例把参数转发给已跑的进程 | 改用 `MainWindowTitle` 判窗口 |
| 快捷方式落到不存在的桌面 | 硬编码 `~/Desktop`，本机桌面在 `E:\Users_E\桌面` | 「桌面被重定向」用例 |
| Linux/mac 规格路径变反斜杠 | 在 Windows 上用 `path.join` 拼别的平台路径 | 「Linux 写 .desktop」用例 |

## 风险

- 快捷方式存的是绝对路径，项目目录挪位置后需要重跑 `--apply`（`launch-ui.mjs` 自身能向上找根，但 `.lnk` 里的指向是死的）。
- `lingcub-ui.vbs` 里 node 路径优先 `D:\software_in\nodejs\node.exe`，不存在才退回 PATH 的 `node`；换机器要重写这一行。
- 面板仍是 15 分钟空闲自退；窗口留着但服务退了会白屏，需要再点一次快捷方式。

### 第 2 轮（2026-12-01）：为什么「看着像浏览器」

负责人追问：参考项目也是浏览器吗，但样式不像。

实测参考实现（`E:\Develop_E\feishu-bridge-claude`）：

- `Feishu Bridge Claude.exe` 只有 207KB，PE 里没有 `electron` / `app.asar` 字样，字符串是
  `ProcessStartInfo` + `node setup\launch-ui.js`——它就是个启动器壳，界面同样跑在浏览器引擎里。
- 但 `setup/launch-ui.js` 比 lingcub 原先的实现多做了四件事，这四件才是「不像浏览器」的来源：

| 差别 | 参考实现的做法 | 不做的后果 |
| --- | --- | --- |
| 专用 profile | `--user-data-dir=data/app-window` | 浏览器已在跑时新进程只是把请求转交老进程，`--window-size` / `--window-position` 被直接丢弃 |
| favicon | 页面声明 `<link rel="icon" href="/favicon.ico">` | Chromium 的任务栏图标取页面 favicon 的 16px 帧；不声明就显示**浏览器自己的图标** |
| 不加 `windowsHide` | 显式注释说明不能加 | 它把 STARTUPINFO 设成 `SW_HIDE`，而浏览器开第一个窗口用 `SW_SHOWDEFAULT` → 窗口建出来是隐藏的 |
| 精简开关 | `--disable-extensions` 等一串 | 全新 profile 会被塞进 PDF 扩展等，空目录几分钟涨到 530MB |

改法：

- `open-window.ts` 增加 `appWindowArgs(url, {profileDir, size, position})` 与 `appPanelWindow(url, root)`：
  建 `data/ui-profile` 专用 profile，补齐 `--window-position` 与那串精简开关，去掉 `windowsHide`。
- 新增 `src/desktop/ui/favicon.ico`（由 `lingcub-ui.ico` 导出的 16/32/48 三帧），页面声明 `<link rel="icon">`，
  `/ui/favicon.ico` 进白名单并给 `image/x-icon` 类型。
- 顺带发现原生控件没跟着主题走：补 `html { color-scheme }`（DSH `theme-presenter.ts` 同款做法）
  与 `scrollbar.css`（DSH `scrollbar.css` 的等价实现，`--dsw-alias-scrollbar-*` 的唯一消费者）。

验证：

- 窗口实测 1280×860（专用 profile 生效前，尺寸会被老进程吞掉），任务栏/标题栏图标是「幺」，
  标题栏随主题变深，滚动条不再是浅色原生条。
- `pnpm test` **787/787 绿**（新增 4 条：favicon 声明与类型、不能加 `windowsHide`、profile 参数、color-scheme）。
- 变异反证：删掉 `<link rel="icon">` → 「页面必须声明 favicon」红；给 spawn 加回 `windowsHide: true` →
  「不能加 windowsHide」红；theme.js 去掉 `style.colorScheme` → 「原生控件明暗跟着走」红。三处还原后全绿。

### 第 3 轮（2026-12-01）：二级页面没跟上

负责人反馈：二级页面（比如追踪）的 UI 没跟着调整。

实测：`/trace` 是内联在 `server.ts` 里的 3792 字符整页 HTML，自带 `<style>`、`ui-monospace` 字体栈、
`#1a7f37` / `#c33` 一套独立颜色——主面板换了 token 它完全不动。插件 iframe 页
（`scenario-analysis/ui/index.html`、`header.html`）同样自带 `#171c26` / `#fff` 与 monospace。

改法：

- 追踪页落成 `src/desktop/trace-page.html`，引同一套 `tokens/components/layout/scrollbar` + `theme.js`，
  按组件类重写（`page-head` / `section` / `table` / `tag` / `empty` / `kv` / `code-block`），
  带三档主题切换且与主面板共用 `localStorage`；`server.ts` 改成懒读文件 + 占位符替换。
- 插件页同样改引 `/ui/tokens.css` 与 `/ui/components.css`，KPI 用组件类；直接打开（无宿主）时 2.5 秒后
  明说「没连上宿主」而不是一直挂「连接宿主…」。
- **修掉一个真 bug**：`/ui/*` 原先要令牌，而插件 iframe 带不上宿主令牌（`ui-catalog.ts:122` 的 URL 无 `t`），
  于是插件页样式全部 403——壳换了但插件页还是裸 HTML。现在 `/ui/` 与 `/plugin-ui/` 一同免令牌，
  白名单仍在 `uiAsset` 收口，接口一律要令牌。
- `copy-assets.mjs` 一并复制 `trace-page.html`；新增 `.app-plain`、`.table-kv`、`.trace-text`、`.code-block`、
  `.text-danger`、`.plugin-*` 等组件类。

验证：`pnpm test` **792/792 绿**（新增 5 条 `DESK-UNIT-011`）；真机截图亮/暗两态与插件页。
变异反证：追踪页加回内联 `<style>`+去 tokens → 「引用三层样式」红；插件页去掉 tokens → 「共用 token」红；
`/ui/` 改回要令牌 → 「静态资源不校验令牌」红。三处还原后全绿。
