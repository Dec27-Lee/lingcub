# 只读能力盘点（咨询出口范围用）

> 取证窗口 2026-11-13 09:49–10:20（本机实测）。只读命令 + `--help` + `auth status`，未发消息、未建/改文档。
> 版本：`lark-cli 1.0.99`（缓存提示可升 1.0.100）、`dws 1.0.66`（可升 1.0.68）。
> 身份：飞书 app `cli_aabbb94f257a5cde`、user=他们叫我跃总 `ou_37acf2…a293`、bot ready；
> 钉钉 corp 北京通通易联、user=李鹏跃 `16246066103211077` `DdR25nbl…6gEq3`。
> ⚠ 飞书 user token 到 2026-11-13 11:20 过期（refresh 到 11-20 09:20）；钉钉 token 到 11-13 11:40。

## 0. 一句话结论

- **能答**：飞书云文档/知识库/云空间搜索/会话历史/任务/多维表格结构 + 钉钉文档搜索与正文/会话历史/待办/日程/找人 → 覆盖「按关键词找资料、读正文、翻最近聊天、看我的待办」。
- **不能答**：飞书全库消息搜索（缺 `search:message`）、飞书日历（缺 `calendar:calendar.event:read`）、飞书按 open_id 取人（缺 `contact:user.basic_profile:readonly`）；飞书按真名找人也基本不可用（见 §3）。
- **铁律**：飞书读用户资源一律 `--as user`；`--as bot` 会「空成功」或报「Bot/User can NOT be out of the chat」，咨询出口不能给 bot 身份。

## 1. 飞书只读能力清单

| # | 能力 | 命令形态 | 身份 | 必填 | 现状 | 实测证据 / 限制 |
|---|---|---|---|---|---|---|
| 1 | 会话列表 | `im +chat-list [--types=p2p,group]` | user/bot（含 p2p 只 user） | — | ✅ | `--page-size 2` → `data.chats` 2 条、`has_more:true`；**键是 `chats` 不是 `items`** |
| 2 | 群成员 | `im +chat-members-list --chat-id oc_…` | user/bot | chat_id | ✅ | `bots:[]`+`users[]` 分桶；`--member-types` 可筛 |
| 3 | 会话历史 | `im +chat-messages-list --chat-id oc_…｜--user-id ou_…` | user/bot | chat_id 或 user-id | ✅ user / ✗ bot | user：自聊 `total:1`；bot：`Bot/User can NOT be out of the chat.`（**报错，不是空成功**） |
| 4 | 单条/批量消息 | `im +messages-mget --message-ids om_…`（≤50） | user/bot | om_ id | ✅ | 取 `om_x100b5437…` → `messages` 长度 1 |
| 5 | 全库消息搜索 | `im +messages-search --query …` | user/bot | 关键词 | ❌ | `missing_scope: search:message` |
| 6 | 话题回复 | `im +threads-messages-list om_/omt_` | user/bot | 消息/话题 id | 未验证 | 帮助存在 |
| 7 | 云文档正文 | `docs +fetch --doc <url|token> --scope full|outline|range|section|keyword --doc-format xml|markdown` | **user**（bot 空成功） | doc | ✅ | wiki URL → `document_id` + outline 全量标题；xml 才有 block id（contracts.md:84） |
| 8 | 知识空间 | `wiki +space-list` | user | — | ✅ | 返回多个 space（工作杂物/随手记…），含 space_id/visibility |
| 9 | 空间节点 | `wiki +node-list --space-id …`、`wiki +node-get --node-token …` | user | space_id / node_token | 部分 | 对**未挂 wiki** 的文档 token：`code 131014 document is not in wiki` → 只有 wiki 挂载节点或 wiki URL 才行 |
| 10 | 云空间搜索 | `drive +search --query/--doc-types/--mine/--edited-since` | user/bot | 可空（纯浏览） | ✅ | 空 query：`total:40`；`--doc-types docx`：total 24，结果键 `results[]`，每项 `result_meta.{token,url,doc_types,owner_name}`，`entity_type: WIKI|DOC` |
| 11 | 多维表格结构 | `base +table-list --base-token …`、`base +base-get` | user | base_token | ✅ | `--base-token`（**不是 `--app-token`**，会报 unknown flag）；3 表：项目汇总/项目回款记录/快速上手；表对象键 `id`（**不是 table_id**） |
| 12 | 多维表格记录 | `base +record-search --format json`、`base +record-list` | user | base_token+table_id（+keyword 与 search-field） | ⚠ 未验证 | `+record-search` 无 keyword 报 validation；`+record-list --jq` 被拒：`--jq does not support ndjson`（默认落 NDJSON 文件）→ 想内联只能走 `--json` 全请求体 |
| 13 | 任务 | `task +get-my-tasks --as user`、`task +search` | **仅 user** | — | ✅ | 返回 `items[]`（guid/summary/completed/members） |
| 14 | 日历/日程 | `calendar +agenda` | user/bot | — | ❌ | `missing_scope: calendar:calendar.event:read` |
| 15 | 妙记搜索 | `minutes +search --query …` | user/bot | 关键词 | ✅ | `items:[]`（空结果，非报错）；`minutes:minutes.search:read` 已授 |
| 16 | 妙记详情 | `minutes +detail`（summary/transcript/keyword） | user/bot | minute token | 未验证 | 无样例 token；`vc:note:read`/`minutes` 相关 scope 已授 |
| 17 | 电子表格 | `sheets`（域） | user | spreadsheet token | 未验证 | `sheets:spreadsheet:read` 已授 |
| 18 | 邮箱 | `mail`（域） | user | — | 未验证 | `mail:user_mailbox:readonly` 已授 |

## 2. 钉钉只读能力清单

| # | 能力 | 命令形态 | 身份 | 必填 | 现状 | 实测证据 / 限制 |
|---|---|---|---|---|---|---|
| 1 | 会话列表 | `dws chat +chat-list` | 本人（无 bot） | — | ✅ | 中台组(5)/【项目】银川私有云实施群(43) 等；字段 `openConversationId/name/memberCount/lastMsgCreateAt/unreadPoint` |
| 2 | 会话历史 | `dws chat +chat-messages --group <openConversationId>｜--user <userId> [--start/--end/--order/--page-all/--limit]` | 本人 | 六选一目标 | ✅ | `count:2`，每条带 `sender/createTime/content`；信封 `contractVersion: im.message-list.v1` + `complete/hasMore/nextPage` |
| 3 | 群名解析 | 同上 `--group "中台组"` | — | — | ⚠ 歧义即拒 | `code 3 / resolution_ambiguous`，返回 `candidates[]`，hint「禁止默认选择第一个候选」→ 模板必须传 openConversationId |
| 4 | 消息搜索/最近/未读/话题 | `+search-msg`、`+at-me`、`+recent-conversations`、`+unread-chats`、`+thread-replies`、`+messages-mget`(≤50) | 本人 | 各自 | 未逐个验证 | 同一 chat 域，帮助存在 |
| 5 | 文档搜索 | `dws doc +find-doc --query … [--limit]` | 本人 | 关键词 | ✅ | `count:10`，每条 `title/token/url`；`--keyword` 亦被接受（同效） |
| 6 | 文档正文 | `dws doc +fetch --node <docId>` | 本人 | node/URL | ✅ | 返回 `content.markdown` + `nodeId` + `title`，`contractVersion: doc.content.v1`；输出很大，必须 `-f json` + 截断 |
| 7 | 知识库 | `dws wiki +space-list`、`+node-search --query` | 本人 | — | 部分 | `+node-search --query 复盘` 退出码 1（报错，未取全）；`+space-list` 未跑 |
| 8 | 待办 | `dws todo +get-my-tasks`（及 +overdue/+due-today/+get-related-tasks/+search） | 本人 | — | ✅ | `count:8`，字段 `subject/taskId/dueTime/priority` |
| 9 | 日历 | `dws calendar +today`（及 +agenda/+next-event/+freebusy/+my-free） | 本人 | — | ✅ | `count:0`，`events:[]`，`complete:true` |
| 10 | 钉盘 | `dws drive +search-docs --query …`（及 +search/+recent/+list/+info） | 本人 | 关键词/目录 | ✅ | `count:10`；`+list/+recent` 未验证 |
| 11 | 找人 | `dws contact +search-user --query 姓名`、`+lookup --name`、`+by-mobile` | 本人 | 关键词/姓名/手机 | ✅ | 见 §3 |
| 12 | 语义找人 | `dws aisearch +search-person --query 姓名` | 本人 | 关键词 | ✅ | 返回 `name/position/supervisor/jobNumber/staffId`（比 contact 多上司与职级） |

## 3. 按姓名找人（能不能用）

| 平台/命令 | 现状 | 关键实测 |
|---|---|---|
| 钉钉 `dws contact +search-user --query 李鹏跃` | **✅ 首选** | `count:1` → `{name:李鹏跃, userId:16246066103211077, openDingTalkId:DdR25nbl…, title:研发组副主管}`。`+lookup --name` 一步拿完整资料；重名会列候选 |
| 钉钉 `dws aisearch +search-person --query 李鹏跃` | ✅ 补充 | 额外给 `supervisor:李健生`、`jobNumber`、`办公地点:北京` |
| 飞书 `contact +search-user --query …`（user） | ⚠ 机制可用、数据几乎没有 | `--query 李鹏跃` → `users:[]`；`--query 跃总` → 1 条（`localized_name:他们叫我跃总`）；`--user-ids me` → 1 条（带 `p2p_chat_id`）；`--has-chatted` → 只有自己。**该账号飞书通讯录里基本只有外部群联系人**，真名搜不到 |
| 飞书 `contact +get-user`（user，含 self） | ❌ | `missing_scope: contact:user.basic_profile:readonly`（token 里只有 `contact:user.base:readonly`） |
| 飞书 `contact +get-user --as bot --user-id ou_…` | ✅ 但信息少 | 只回 `open_id/union_id/mobile_visible`，**没有姓名** |
| 飞书 scope 报错信封 | 注意 | 本次 3 条 missing_scope（get-user / messages-search / calendar）**都没有 `console_url`、没有 `code`**，只有 `missing_scopes[]`+`hint`（device flow）。补权限只能 `lark-cli auth login --scope "…" --no-wait --json` 拿设备码，再去 `--device-code` 完成 |

## 4. 缺口汇总（要答得出咨询，还差什么）

1. **飞书 `search:message`**：没有全库消息检索；只能「已知 chat_id 翻历史」——咨询问「上次谁说过 X」时必然答不出。
2. **飞书 `calendar:calendar.event:read`**：整个日历域不可用（`+agenda` 直接 missing_scope）。
3. **飞书 `contact:user.basic_profile:readonly`**：不能按 open_id 反查姓名/部门，群成员只给 `ou_`。
4. **飞书 user token 今日 11:20 过期**：过期即全部读命令 401；咨询链路必须带 refresh/失败提示。
5. **多维表格记录**没有稳定内联入口（`+record-list` 落盘、`+record-search` 要 keyword+search-field）。
6. **钉钉 `wiki +node-search`** 未跑通（退出码 1）；**飞书 `wiki +node-list`**、`sheets`、`mail`、`minutes +detail` 未验证。
7. **平台歧义**：钉钉群名/人名都要先解析成稳定 ID（openConversationId / userId），重名会 `resolution_ambiguous` 直接拒。

## 5. 建议接法（配置模板 + 能力名 + 白名单）

现状形状（已核对）：`config/lingcub.yaml` 的 `plugins.<slug>` 下 `{ plugin: capability-* , binary, args: [...] }`，
`args` 是 `{{占位符}}` 模板，由 `src/plugin-kit/template.ts:renderArgs` 渲染、`spawn.ts:runOnce` 起子进程；
能力名在 `provides: [{ name, effect }]` 声明（如 `capability-ai/index.ts:154` 的 `ai.summarize` + `effect:'none'`），
`input/output` 是 zod 白名单（`docs/design/plugin-contract.md:97`）。

**一对一只读能力 = 一条模板 + 一个 `query.*` 能力名（effect 一律 `none`）**，例如：

```yaml
plugins:
  query-feishu:
    plugin: capability-query
    enabled: true
    binary: lark-cli
    # 能力名 → 参数模板，一条能力一条
    args:
      query.feishu.doc:     ['docs','+fetch','--as','user','--doc','{{doc}}','--scope','{{scope}}','--doc-format','markdown','--format','json']
      query.feishu.drive:   ['drive','+search','--as','user','--query','{{query}}','--doc-types','{{types}}','--page-size','{{limit}}','--format','json']
      query.feishu.msgs:    ['im','+chat-messages-list','--as','user','--chat-id','{{chatId}}','--page-size','{{limit}}','--no-reactions','--format','json']
      query.feishu.mget:    ['im','+messages-mget','--as','user','--message-ids','{{ids}}','--format','json']
      query.feishu.wiki:    ['wiki','+space-list','--as','user','--format','json']
      query.feishu.base:    ['base','+table-list','--as','user','--base-token','{{baseToken}}','--format','json']
      query.feishu.task:    ['task','+get-my-tasks','--as','user','--page-all','--format','json']
      query.feishu.minutes: ['minutes','+search','--as','user','--query','{{query}}','--format','json']
  query-dingtalk:
    plugin: capability-query
    enabled: true
    binary: dws
    args:
      query.dingtalk.doc:   ['doc','+fetch','--node','{{node}}','-f','json']
      query.dingtalk.find:  ['doc','+find-doc','--query','{{query}}','--limit','{{limit}}','-f','json']
      query.dingtalk.msgs:  ['chat','+chat-messages','--group','{{openConversationId}}','--limit','{{limit}}','-f','json']
      query.dingtalk.todo:  ['todo','+get-my-tasks','-f','json']
      query.dingtalk.cal:   ['calendar','+today','-f','json']
      query.dingtalk.drive: ['drive','+search-docs','--query','{{query}}','-f','json']
      query.dingtalk.person:['contact','+search-user','--query','{{name}}','-f','json']
```

**白名单（咨询可用，默认全开）**：`query.feishu.doc / drive / wiki / base / task / minutes / msgs(仅白名单 chat_id) / mget`；
`query.dingtalk.doc / find / msgs(仅白名单 openConversationId) / todo / cal / drive / person`。

**默认不给咨询用**：

| 能力 | 为什么 |
|---|---|
| `dws doc +export` / `lark-cli docs export` / `drive +download` | 批量导出＝把整份资料搬出平台，越权面最大 |
| `im +chat-list --types=p2p`（全量）、`im +chat-messages-list --user-id 任意人` | 等于读**别人的私聊**；只允许本人私聊或白名单会话 |
| `dws chat +chat-messages` 不传稳定 ID（`--group 群名`） | 重名会歧义拒，且容易误读别的同名群 |
| 通讯录全量列举（无 query 的 `+search-user`、`+list-dept-members`、`dept list-members`） | 一次拉全组织人员，属人事数据 |
| `mail`、`base +record-list`（落 NDJSON 文件）、任何 `--page-all` 无 `--page-limit` | 敏感邮箱／落盘副作用／无限翻页成本 |
| `--as bot` 读用户资源 | 空成功，等于给模型喂空数据还当结论 |

**实现注意**：① 每条模板显式 `--format json`/`-f json`，输出用 `extractJson` 解析（一次性命令是多行美化 JSON，contracts.md:26）；
② 每次调用都是一个子进程且要重新取 token，咨询一问最多串 2–3 条，禁止在卡片刷新路径上调用；
③ 钉钉 `+chat-messages`/`+fetch` 输出可达数百 KB，进模型前必须 `--fields`/`--jq`/截断；
④ 缺 scope 时报错要原样透给用户（带 `missing_scopes` + 补权命令），不要静默降级成「没找到」。
