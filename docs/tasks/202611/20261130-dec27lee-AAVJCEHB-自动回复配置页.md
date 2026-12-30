# 20261130-dec27lee-AAVJCEHB 自动回复配置页

- **任务 ID**：20261130-dec27lee-AAVJCEHB
- **任务名**：自动回复配置页
- **创建人**：Dec27-Lee
- **创建时间**：2026-11-30 13:52:00
- **最后更新人**：Dec27-Lee
- **更新时间**：2026-11-30 14:30:00
- **相关材料**：
  - [任务索引](../INDEX.md)
  - [参考实现 auto-reply 插件](../../../../feishu-bridge-claude/plugins/auto-reply/index.js)（本机 `E:\Develop_E\feishu-bridge-claude`，非本仓库）

## 1. 需求描述

参考项目 `feishu-bridge-claude` 的「自动回复」配置页：一句回复 + 一组触发条件（时机 `stopped`/`busy`、可选匹配文本 prefix/contains/regex），
策略从上往下先命中先生效；命中后由常驻进程替人往窗口投递一句话。要求在 lingcub 里也有**同样的编辑交互**，
而不是让人手写 JSON。

现状核对（读代码后的事实，不是猜测）：

| 层 | 位置 | 状态 |
| --- | --- | --- |
| 策略判定（纯函数） | `src/routing/auto-reply.ts`（`decideAutoReply` / `policyProblem`） | 已实现，8 条单测 |
| 巡检与投递 | `src/kernel/pipeline.ts:1951` `autoReplyTick`（`pollSeconds` 节流、`canAutoReply` 冷却、`post_message` 带 `[来自用户本人 · 自动回复]` 信封） | 已实现，含端到端用例 |
| 配置项 | `config/lingcub.yaml` 的 `auto_reply.{enabled,pollSeconds,cooldownSeconds,policies}` | 已实现 |
| 页面 | `src/desktop/app-page.html:363` 把 `auto_reply.policies` 渲染成 **JSON 文本框** | **缺**：没有条件可视化、不能新增/删除/排序、写错只能靠肉眼 |

所以本次不是「补功能」，是**把已生效的配置补上可用的编辑界面**。

### 完成判定

1. 配置页的「自动回复」分组里，`policies` 不再是 JSON 文本框：每条策略一张卡（回复内容 + 触发条件中文摘要 + 启用开关 + 编辑 + 删除 + 上移/下移），可「新增一条」。
2. 编辑弹窗里能改回复内容，能增删触发条件，每个条件能选时机、填秒数、增删匹配文本并选比对方式。
3. 页面上保存后，写进 `data/local.json` 覆盖层的 `auto_reply.policies` 结构正确；非法输入（空回复、无触发条件、busy 带匹配文本）被拒并说明原因，不落盘。
4. 空匹配文本行不会被当成「匹配一切」写进配置。

## 2. 技术设计

### 2.1 为什么做在宿主配置页，不做成插件 UI 页

插件 `ui.json` 贡献的页面是**静态 iframe，刻意不接触宿主 API**（`src/desktop/server.ts:467` 注释与鉴权分支：
`/plugin-ui/` 不走令牌校验，也不注入令牌）。配置写入必须经宿主 `/api/config`（带令牌、按字段 `coerce`、经 zod 校验后写覆盖层），
所以编辑器只能落在宿主页面里。新增一个 scenario 插件反而要扩内核扩展面（给插件发配置写权限），与本任务收益不匹配。

### 2.2 字段类型：新增 `policies`

`src/kernel/config-schema.ts` 把 `auto_reply.policies` 的 `kind` 从 `json` 改为 `policies`。
页面按 kind 选控件：`policies` → 结构化编辑器。别的结构化配置（别名表等）继续走 `json`，不受影响。

### 2.3 规范化放在纯函数里，不放页面

页面只负责收集草稿（用户可能留空行、留半截条件），**落盘前必须规范化**。规范化放
`src/routing/auto-reply.ts` 的 `normalizePolicies`（纯函数、可单测），由 `/api/config` 在 `coerce` 阶段调用：

- `reply`：trim；空 → 报错 `第 N 条：自动回复内容不能为空`。
- `triggers`：至少一个；`when` 缺省 `stopped`，只允许 `stopped`/`busy`。
- `stopped` 的 `afterSeconds`：`>0` 才保留（0 = 一结束就判，等价于不填）。
- `busy`：`busySeconds` 必填且 `>0`；带匹配文本 → 报错（这一轮还没结束，没有「最后一句」可比）。
- `match`：兼容旧写法字符串（视为 `contains`）；数组项 `mode` 非法退 `prefix`，`text` trim 后**空的丢掉**；
  丢完为空则整个 `match` 不保留。
  **为什么必须丢空文本**：`prefix` 模式下空串对任何文本都 `startsWith` 成立，一行没填的空行会变成「匹配一切」。
- 策略顺序原样保留（顺序即优先级）。

页面侧再做一次同样的即时校验（编辑弹窗里就地提示），服务端仍是唯一判定方——页面校验只是省一次往返。

### 2.4 数据流

```
配置页（草稿 policyDraft） --POST /api/config {values:{'auto_reply.policies': [...]}}-->
  coerce('policies') → normalizePolicies → 失败 400（逐字段原因）
                                        → 成功 writeOverlay(data/local.json)
```

`state.values` 来自 `loadConfigLayered`（基线 + 覆盖层），保存后重新拉一次即可回显。

### 2.5 不做

- 「只看改动」「恢复本页默认」：参考页有，但需要新 API（基线/覆盖层差量）。本批不做，避免为两按钮扩接口。
- 拖拽排序：用上移/下移两个按钮达到同样效果，不引入拖拽库。

## 3. 实施计划

### 第 1 轮（2026-11-30）

1. `src/routing/auto-reply.ts`：新增 `normalizePolicies(input: unknown): Policy[]`（抛 `Error` 带中文原因）。
2. `src/kernel/config-schema.ts`：`auto_reply.policies` kind `json` → `policies`，note 改成页面操作提示。
3. `src/desktop/server.ts`：`coerce` 增加 `policies` 分支（调用 `normalizePolicies`），`/api/config` 逐字段 try/catch 报错。
4. `src/desktop/app-page.html`：`policies` kind 的结构化编辑器 + 编辑弹窗 + 样式。
5. 测试：
   - `tests/specs/routing/auto-reply.test.ts`：规范化（trim、丢空匹配行、busy 校验、afterSeconds=0 省略、字符串旧写法）。
   - `tests/specs/kernel/config-schema.test.ts`：kind 断言改为 `policies`。
   - `tests/specs/desktop/desktop-page.test.ts`：页面含结构化编辑器锚点（不再是 JSON 文本框）。
6. 验证：`pnpm build && pnpm test`；对「丢空匹配行」做变异反证（去掉过滤后用例必须红）；面板冒烟（起 `lingcub ui`，页面能渲染策略卡并保存）。

**本轮结果**：见下方「验证记录」。

### 第 2 轮（2026-11-30）

起因：用户反馈「claude code 窗口报错时没有自动发消息」。核对后确认**不是 bug，是默认值**：

| | 幺幺零（改前） | 参考项目（现在生效的） |
| --- | --- | --- |
| 总开关 | `false` | `true`（plugin.json 默认） |
| 巡检间隔 | 5 秒 | 5 秒 |
| 冷却 | 60 秒 | 30 秒（config.json 覆盖） |
| 策略 | `[]` | 两条：①「本轮结束 + 正文以 `API Error:` / `[reasoning unavailable]` 开头 → 会话刚才卡住了，继续完成任务」**启用**；②「安静 900 秒或跑超 1800 秒 → 继续刚才那件事」默认关 |

用户口径：**按参考项目现在的配置当幺幺零的默认，并把开关打开**。所以第 2 轮改的是默认值本身，不是加配置：

- `src/kernel/config.ts`：`auto_reply` 的 zod 默认改成与参考项目一致（`enabled: true`、`cooldownSeconds: 30`、两条策略原样）。
- `config/lingcub.yaml`：基线写成同一份（注释说明「这份默认 = 参考项目现在生效的那份」）。
- `src/kernel/runtime.ts`：启动时打一行 `自动回复：开（每 5 秒看一次，冷却 30 秒，2 条策略 / 启用 1 条）`。
  巡检没命中时是完全静默的，没有这行，「到底开没开」只能回去翻配置——这次就是被问到这个。
- 测试：`routing/auto-reply.test.ts` 加「默认配置：与参考项目一致，报错正文能直接命中」——
  同时钉住**默认值**与**仓库基线 yaml**（两边不一致会「换台机器行为不一样」）。

生效方式：常驻进程启动时读一次配置，**要重启 `lingcub run` 才生效**（面板「保存并重启」也行）。

仍存在的已知限制（不是本轮引入）：dsh 会话没有 Stop 钩子 → 没有 `last_stop_at`/`last_text`，
所以 `stopped` 类条件对 dsh 窗口不会触发（claude 窗口正常：实测 290 条会话里 213 条有这两个字段）。
如果那轮 claude 是**进程直接崩掉**、Stop 钩子没到，`last_text` 不会更新，同样匹配不到——
这时只能靠第二条（`busy` / 安静超时）兜底，或者把条件放宽成 `contains`。

更隐蔽的一条（读 `Pipeline.autoReplyTick` 的判定得出，未单独造例复现）：`busy` 是拿
`last_active_at > last_stop_at` 推的。如果 Stop 钩子没到、而之后又有人/策略往窗口投过消息，
`last_active_at` 会一直大于上一轮的 `last_stop_at`，这个窗口就被**永久判成「在跑」**——
`stopped` 类条件永远不判，`busy` 类条件的秒数也会一路涨。要根治得给「这一轮还在跑」换个硬事实
（转录 mtime / claude 的会话状态文件），不是改默认值能解决的。

## 验证记录

### 第 1 轮（2026-11-30）

改了什么：

- `src/routing/auto-reply.ts`：新增 `normalizePolicies`（落盘前收口）+ `normalizeMatch`（丢空匹配行、旧字符串写法按 contains）。
- `src/kernel/config-schema.ts`：`FieldKind` 增 `policies`，`auto_reply.policies` 从 `json` 改为 `policies`。
- `src/desktop/server.ts`：`coerce` 增 `policies` 分支（调 `normalizePolicies`），`/api/config` 逐字段 try/catch，把「第几条、哪个条件不对」原样回给页面。
- `src/desktop/app-page.html`：策略编辑器（卡片 + 中文条件胶囊 + 启用/编辑/删除/上下移 + 新增）、编辑弹窗（时机/秒数/匹配文本增删 + 就地校验）、保存后按落盘结果回显。
- 测试：`routing/auto-reply.test.ts` +3、`desktop/settings-policies.test.ts` 新增 3、`desktop/runtime.test.ts` +1、`kernel/config-schema.test.ts` 改 1 断言、`desktop/desktop-page.test.ts` +1；两处 `suite.yaml` 与 `desktop/case.md` 同步登记（新增 `DESK-UNIT-007`）。

实测（本机，2026-11-30）：

| 检查 | 结果 |
| --- | --- |
| `pnpm build` | 绿（exit 0） |
| `pnpm test:check` | 绿：134 条场景 / 132 个用例文件 |
| `pnpm test` 全量 | **749 通过 / 0 失败**，61.9s |
| 定向：`routing/auto-reply.test.ts` | 12 通过 |
| 定向：`desktop/runtime.test.ts` | 11 通过（含新增的策略落盘用例） |
| 定向：`desktop/settings-policies.test.ts` | 3 通过 |

变异反证（都真红过，改回后转绿）：

| 变异 | 该红的用例 |
| --- | --- |
| `normalizePolicies` 去掉空匹配行过滤 | `自动回复策略规范化：去空白、丢空匹配行…` 与 `…整组只剩空行…` 2 条 |
| `/api/config` 的 `policies` 分支直接返回原值（不规范化） | `桌面面板：自动回复策略按结构化草稿落盘…`（回复没去空白） |
| 页面 `readPolicyForm` 不丢空匹配行 | `配置页：编辑弹窗读表单，空匹配行不写进草稿` |

页面脚本的验证方式：面板页脚本没有独立模块，把它整段放进最小 DOM 桩里跑（`tests/specs/desktop/settings-policies.test.ts`），
断言卡片渲染、条件中文说明、弹窗读表单后的草稿、校验拒绝。**未覆盖**：真实浏览器里的视觉与鼠标点击链路——
headless Edge `--dump-dom` 在本页上会挂住（有定时器与轮询），本批改用 DOM 桩，视觉留给人工看一眼。

## 后续（未做，按需再排）

- 「只看改动」「恢复本页默认」两个按钮需要新 API（基线 vs 覆盖层差量），本批不做。
- dsh 会话没有 Stop 钩子，`last_stop_at` 不会更新：`stopped` 类条件目前只对 claude 窗口可靠生效（`busy` 类不受影响）。
  这是既有行为，不是本批引入的；要在 dsh 上也支持，需要先给 dsh 补「这一轮结束」的事实来源。

### 第 2 轮（2026-11-30，默认值对齐）

实测：

| 检查 | 结果 |
| --- | --- |
| 生效配置（`loadConfigLayered`，含 `data/local.json`） | `enabled: true`、`pollSeconds: 5`、`cooldownSeconds: 30`、两条策略；与基线一致（无覆盖层） |
| `pnpm build` | 绿 |
| `pnpm test` 全量 | **750 通过 / 0 失败** |
| 真实重启（写 `data/restart-request`，supervise 拉起新进程 pid 46240） | 日志实测 `自动回复：开（每 5 秒看一次，冷却 30 秒，2 条策略 / 启用 1 条）` |

变异反证：把 zod 默认 `enabled` 改回 `false` → 「默认配置：与参考项目一致…」立刻红（`默认开着（参考项目 plugin.json 默认 enabled=true）`），改回后转绿。

### 第 3 轮补充（2026-11-30，去掉自动回复的固定抬头）

负责人要求：自动回复不能带 `[来自用户本人 · 自动回复]（这条是按你的策略自动发的，不是你现在打的）` 这段固定文本，
模型看到的只能是策略里那句原话。

· `Pipeline.autoReplyTick` 投递的 `post_message` 增 `raw: true`，`post_message` 分支据此跳过 `withEnvelope`（飞书信封也不套）。
· `AUTO_REPLY_ENVELOPE` 常量删除；`SessionStart` 约定里「以该标记开头的是策略自动发的」两行一并删掉（不再有标记可教）。
· 测试改硬断言：`posted[0] === '继续把剩下的改完'`（两条端到端），`hooks` 里断言注入文本**不含**「自动回复」。

验证：`pnpm build` 绿；`pnpm test` 769 条 767 通过（2 条子进程用例并行超时、单跑通过）；常驻进程已重启（pid 28188）生效。

### 第 3 轮（2026-11-30，报错轮次不触发的真因）

现象：默认值改成「开 + 报错续跑」并重启后，用户仍有 claude 会话报 API Error 而没自动发。

取证（都是实测）：

| 证据 | 内容 |
| --- | --- |
| `data/lingcub.log` | `07:03:18 接进飞书：tt-design-space-ai-ff（claude a9709edf）`、`07:03:37 会话改名：sess-local-a9709edf → API Error 响应中断`；同一时段大量 `钩子：未知会话 …（不是本进程起的），忽略` |
| 库里的会话事实 | `sess-local-a9709edf`：`last_stop_at` 空、`last_text` 空 → **Stop 钩子从头到尾没到** |
| 转录 | 该转录里「API Error」只出现在一条 `tool_result` 的 grep 输出里；报错本身只体现在 `ai-title: "API Error 响应中断"`，终端那句 `● API Error: The response stopped arriving.` 没进转录 |
| 实时状态文件 | `~/.claude/sessions/<pid>.json` 存在（`status: busy`、`statusUpdatedAt`、`messagingSocketPath`），参考项目用它判「在跑」；我们此前没用 |

结论：**事实源选错了**。自动回复原先只看 `sessions.last_text / last_stop_at`（Stop 钩子写的），
而报错那一轮钩子根本没来；匹配面又只有正文 + `prefix "API Error:"`（带冒号），连标题「API Error 响应中断」都命中不了。

本轮改动：

1. 新增 `src/kernel/turn-facts.ts`：从**转录**采事实——`text`（本轮最后一句助手正文）、
   `title`（`ai-title`/`custom-title`）、`busy`（转录 90 秒内有写入）、`idleSeconds`、`busySeconds`（本轮开始时间算）；
   dsh 走 `lastDshTurn`；读不到转录返回 null，由调用方退回库里的记录（旧路径保留）。
   目录可用 `LINGCUB_CLAUDE_PROJECTS_DIR` 覆盖（测试用）。
2. `src/routing/auto-reply.ts`：`Facts.title` 参与比对——正文或标题**任一**命中即命中。
3. **防误发守卫**：本轮已经有正文时 `title` 不参与比对（`turn-facts` 里把 title 置空）。
   原因：claude 的标题会停在上一次报错上，只看标题会把「正常收尾的一轮」判成报错。
4. 默认策略 `prefix` → `contains`（`API Error` / `reasoning unavailable`）：报错落在正文时是 `● API Error: …`（不在行首），
   落在标题时没有冒号。`config.ts` 默认与 `config/lingcub.yaml` 同步。
5. `Pipeline.autoReplyTick` 优先用转录事实，`turnFacts` 为 null 才退回 `store.sessionFacts`。

顺带修掉一个页面 bug（看配置页时发现）：直接带 `#/settings` 打开/刷新时，配置页会**永远停在「读取配置中…」**——
`settingsDrawn` 在 state 就绪前就被置 true，而 `loadState` 只在概览/消息页重画。现在 `loadState` 会在
「配置页画过但配置刚到」时补画一次（`settingsStale` 标志），并加了回归用例与变异反证。

验证：

| 检查 | 结果 |
| --- | --- |
| `pnpm build` | 绿 |
| `pnpm test` 全量 | **756 通过 / 0 失败**；`pnpm test:check` 135 场景 / 133 文件 |
| 新增用例 | `kernel/turn-facts.test.ts`（4 条，登记 `KERNEL-UNIT-044`）+ `routing` 里「报错那一轮 Stop 钩子没到，靠转录标题也能命中」（转录驱动、真跑 `autoReplyTick` → 发件箱 → `post`） |
| 变异反证 | ① `autoReplyTick` 不用转录事实（`facts=null`）→ 该 e2e 红；② 去掉「有正文就不看标题」守卫 → `turn-facts` 的守卫用例红 |
| 重启前干跑（只读） | 9 个 active 会话里只有 `sess-local-a9709edf` 标题含 API Error，但当时 `busy=true` → 不命中；其余全部不命中 → 重启不会误发 |
| 重启后 | 新进程 pid 57872，日志 `自动回复：开（每 5 秒看一次，冷却 30 秒，2 条策略 / 启用 1 条）`；暂无命中（窗口都在跑） |
