/**
 * 只读查询能力：一张「白名单工具 → 参数模板」表，两个能力。
 *
 * `query.list` 告诉调用方有什么可查（名字/说明/必填参数/是否本机实测过）；
 * `query.run` 按该工具的模板渲染 argv → `runOnce` → 回 `{code, stdout, stderr}`。
 *
 * 安全约束（动之前重读一遍）：
 * - 参数只能经 `renderArgs` 进 argv，永远不拼 shell 字符串（`runOnce` 不起 shell）。
 * - 渲染后仍有 `{{占位符}}` 就拒绝执行，不把模板原文发给 CLI。
 * - 加载期挡掉写入/导出类子命令（`doc +export`、`drive +download`、`--page-all`、`mail` …）。
 * - 未知工具、缺必填参数、命令起不来一律返回 `code:-1` + `error`，不抛——调用方要能降级。
 */

import { z } from 'zod'
import type { ManifestV2, PluginContextV2 } from '../../domain/plugin-v2.ts'
import { runOnce } from '../../plugin-kit/spawn.ts'
import { assertNoPlaceholders, renderArgs } from '../../plugin-kit/template.ts'

const ToolSchema = z
  .object({
    name: z.string().min(1),
    description: z.string().default(''),
    binary: z.string().min(1),
    /** argv 模板：`{{占位符}}` 由调用方参数渲染，一处只放一个参数，不拼串 */
    args: z.array(z.string()).min(1),
    timeoutMs: z.number().int().positive().optional(),
    maxChars: z.number().int().positive().optional(),
    /** 是否本机实测过这条命令形态；没实测的必须写 false 并在 description 里说清 */
    verified: z.boolean().default(false),
  })
  .strict()

type ToolConfig = z.input<typeof ToolSchema>

/**
 * 默认白名单：来源 `docs/tasks/_scratch/capability-inventory.md` 的「进白名单」清单
 * （2026-11-13 本机实测，lark-cli 1.0.99 / dws 1.0.66）。
 *
 * 故意不在这里的：`doc +export` / `drive +download`（批量搬走资料）、
 * `im +chat-messages-list --user-id`（读别人的私聊）、`mail`（敏感邮箱）、
 * 任何 `--page-all`（无限翻页）、通讯录全量列举（一次拉全组织人员）。
 * 飞书读用户资源一律 `--as user`：`--as bot` 是「空成功」，等于把空数据当结论。
 */
const DEFAULT_TOOLS: readonly ToolConfig[] = [
  // ---- 钉钉（本人身份，无需 bot）----
  {
    name: 'dingtalk.chat-list',
    description:
      '列我的钉钉会话（name/openConversationId/memberCount/unreadPoint）。读某个群的历史前先用它拿 openConversationId——群名不能直接当参数传，重名会 resolution_ambiguous。',
    binary: 'dws',
    args: ['chat', '+chat-list', '-f', 'json'],
    verified: true,
    maxChars: 12000,
  },
  {
    name: 'dingtalk.chat-history',
    description:
      '读钉钉某个会话的最近消息。openConversationId 要先用 `dws chat +chat-list` 取：传群名会 resolution_ambiguous 直接拒；limit 是返回条数上限。',
    binary: 'dws',
    args: ['chat', '+chat-messages', '--group', '{{openConversationId}}', '--limit', '{{limit}}', '-f', 'json'],
    verified: true,
  },
  {
    name: 'dingtalk.doc-search',
    description: '按关键词搜钉钉文档，返回标题/token/url；limit 是返回条数上限。',
    binary: 'dws',
    args: ['doc', '+find-doc', '--query', '{{query}}', '--limit', '{{limit}}', '-f', 'json'],
    verified: true,
  },
  {
    name: 'dingtalk.doc-fetch',
    description: '读钉钉文档正文（content.markdown）；输出可达数百 KB，按 maxChars 截断后再看。',
    binary: 'dws',
    args: ['doc', '+fetch', '--node', '{{node}}', '-f', 'json'],
    verified: true,
  },
  {
    name: 'dingtalk.todo-my',
    description: '列我自己的钉钉待办（subject/taskId/dueTime/priority）。',
    binary: 'dws',
    args: ['todo', '+get-my-tasks', '-f', 'json'],
    verified: true,
  },
  {
    name: 'dingtalk.calendar-today',
    description: '我今天的钉钉日程（events[]；空结果就是 count:0）。',
    binary: 'dws',
    args: ['calendar', '+today', '-f', 'json'],
    verified: true,
  },
  {
    name: 'dingtalk.drive-search',
    description: '搜钉盘文件。',
    binary: 'dws',
    args: ['drive', '+search-docs', '--query', '{{query}}', '-f', 'json'],
    verified: true,
  },
  {
    name: 'dingtalk.person-search',
    description: '按姓名在钉钉找人（返回 userId/title，重名会列候选）；必填关键词，不做全量列举。',
    binary: 'dws',
    args: ['contact', '+search-user', '--query', '{{query}}', '-f', 'json'],
    verified: true,
  },
  // ---- 飞书（--as user：bot 读用户资源是「空成功」）----
  {
    name: 'feishu.chat-list',
    description: '列我的飞书会话（结果键是 chats，不是 items）；limit 是返回条数上限。',
    binary: 'lark-cli',
    args: ['im', '+chat-list', '--as', 'user', '--page-size', '{{limit}}'],
    verified: true,
  },
  {
    name: 'feishu.chat-history',
    description:
      '读某个飞书会话的历史消息。只按 chatId 读，不提供 --user-id（那等于读别人的私聊）；只取首页，不做全量翻页。',
    binary: 'lark-cli',
    args: ['im', '+chat-messages-list', '--as', 'user', '--chat-id', '{{chatId}}'],
    verified: true,
  },
  {
    name: 'feishu.doc-fetch',
    description:
      '读飞书云文档正文（markdown，含 outline）。拿不到 block id——要块 id 得走 xml，本工具不做；bot 身份会空成功，必须 user。',
    binary: 'lark-cli',
    args: ['docs', '+fetch', '--as', 'user', '--doc', '{{doc}}', '--scope', 'full', '--doc-format', 'markdown'],
    verified: true,
  },
  {
    name: 'feishu.wiki-nodes',
    description:
      '列飞书知识库某空间下的节点。未实测：`wiki +space-list` 可用，`+node-list` 只在契约里核对过旗标；对没挂 wiki 的文档 token 会报 131014 document is not in wiki。',
    binary: 'lark-cli',
    args: ['wiki', '+node-list', '--as', 'user', '--space-id', '{{spaceId}}'],
    verified: false,
  },
  {
    name: 'feishu.drive-search',
    description: '按关键词搜飞书云空间（结果键 results[]，每项 result_meta 里有 token/url/doc_types）。',
    binary: 'lark-cli',
    args: ['drive', '+search', '--as', 'user', '--query', '{{query}}'],
    verified: true,
  },
  {
    name: 'feishu.task-my',
    description: '列我的飞书任务（items[]）。只接受 user 身份；不带 --page-all，批量翻页不进白名单。',
    binary: 'lark-cli',
    args: ['task', '+get-my-tasks', '--as', 'user'],
    verified: true,
  },
  {
    name: 'feishu.minutes-search',
    description: '按关键词搜我的飞书妙记（items[]；空结果不是报错）。',
    binary: 'lark-cli',
    args: ['minutes', '+search', '--as', 'user', '--query', '{{query}}'],
    verified: true,
  },
  {
    name: 'feishu.contact-search',
    description:
      '按姓名/关键词搜飞书通讯录，返回 open_id 与显示名（localized_name）。注意显示名可能和你说的名字不一致（本机实测搜真名「李鹏跃」返回空，搜「跃总」才命中），搜不到就换个叫法。',
    binary: 'lark-cli',
    args: ['contact', '+search-user', '--as', 'user', '--query', '{{query}}'],
    verified: true,
  },
  {
    name: 'feishu.messages-search',
    description:
      '跨会话搜消息内容（要 search:message 权限，2026-11-13 已授权并实测）。返回命中的 chat_id / message_id / 片段，用来回答「谁在哪说过什么」；limit 是条数上限。',
    binary: 'lark-cli',
    args: ['im', '+messages-search', '--as', 'user', '--query', '{{query}}', '--page-size', '{{limit}}'],
    verified: true,
  },
  {
    name: 'feishu.calendar-agenda',
    description:
      '看我自己的飞书日程（默认今天，返回日程标题/时间/参会人）。问「我今天/接下来有什么会」用这条。',
    binary: 'lark-cli',
    args: ['calendar', '+agenda', '--as', 'user'],
    verified: true,
  },
  {
    name: 'feishu.contact-self',
    description:
      '读我自己的飞书资料（姓名/部门/职位/邮箱）。问「我是哪个部门的」「我的邮箱」这类关于自己的问题时用。',
    binary: 'lark-cli',
    args: ['contact', '+get-user', '--as', 'user'],
    verified: true,
  },
]

const ConfigSchema = z
  .object({
    tools: z.array(ToolSchema).default([...DEFAULT_TOOLS]),
    /** 单条命令的默认超时；工具可以各自覆盖 */
    timeoutMs: z.number().int().positive().default(30_000),
    /** stdout/stderr 默认截断长度；工具可以各自覆盖 */
    maxChars: z.number().int().positive().default(8000),
  })
  .strict()

type Config = z.infer<typeof ConfigSchema>
type Tool = z.infer<typeof ToolSchema>
type IndexedTool = Tool & { params: string[] }

/** 写入/导出类子命令：白名单工具只能是读命令。命中即加载失败，不靠调用方自觉。 */
const WRITE_TOKENS: readonly string[] = [
  '+create',
  '+update',
  '+delete',
  '+complete',
  '+export',
  '+download',
  '+upload',
  '+import',
  '+copy',
  '+move',
  '+rename',
  '+overwrite',
  '+append',
  '+patch',
  '+send',
  '+reply',
  '+forward',
  '+transfer',
  '+cancel',
  '+pin',
  '+unpin',
  '+recall',
  '+withdraw',
  '+messages-send',
  '+messages-reply',
  '+messages-delete',
]

/** 高风险旗标：批量翻页与「自动确认」都不进只读白名单。 */
const WRITE_FLAGS: readonly string[] = ['--yes', '--page-all', '--force']

/** 整域不给：邮箱。 */
const WRITE_DOMAINS: readonly string[] = ['mail']

/** 命令行里出现了写入动作就拒绝这条工具（加载期，不是运行期）。 */
function assertReadOnlyTool(tool: Tool): void {
  const domain = tool.args[0]?.toLowerCase() ?? ''
  if (WRITE_DOMAINS.includes(domain)) {
    throw new Error(`工具 ${tool.name} 属于不开放的域：${domain}（只读白名单不给邮箱）`)
  }
  for (const arg of tool.args) {
    const a = arg.toLowerCase()
    if (WRITE_TOKENS.includes(a)) {
      throw new Error(`工具 ${tool.name} 含写入动作 ${arg}：白名单工具只允许读取类子命令`)
    }
    if (WRITE_FLAGS.includes(a)) {
      throw new Error(`工具 ${tool.name} 含批量/免确认旗标 ${arg}：只读白名单不给批量导出`)
    }
  }
}

/**
 * 加载期检查占位符形态：`renderArgs` 只认 `{{小写标识}}`，别的写法会被原样塞进 argv。
 * 所以 `{{doc-url}}`、`{{ 参数 }}` 这类必须在加载时就报出来，而不是等命令报 unknown flag。
 */
function assertTemplateShape(tool: Tool): void {
  for (const arg of tool.args) {
    for (const m of arg.matchAll(/\{\{[^}]*\}\}/g)) {
      if (!/^\{\{\w+\}\}$/.test(m[0])) {
        throw new Error(`工具 ${tool.name} 的占位符不合法：${m[0]}（只认 {{名字}}，会原样进 argv）`)
      }
    }
  }
}

/** 从 argv 模板推出必填参数：模板里出现的占位符就是调用方必须给的参数。 */
export function templateParams(args: readonly string[]): string[] {
  const out: string[] = []
  for (const arg of args) {
    for (const m of arg.matchAll(/\{\{(\w+)\}\}/g)) {
      const key = m[1]
      if (key && !out.includes(key)) out.push(key)
    }
  }
  return out
}

function clip(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}…` : s
}

const ToolInfo = z.object({
  name: z.string(),
  description: z.string(),
  params: z.array(z.string()),
  verified: z.boolean(),
})

const RunInput = z.object({
  tool: z.string().min(1),
  params: z.record(z.string()).default({}),
})

const RunOutput = z.object({
  /** 进程退出码；-1 表示没跑（未知工具/缺参数/启动失败/超时），原因在 error */
  code: z.number(),
  stdout: z.string(),
  stderr: z.string(),
  error: z.string().optional(),
})

/** 命令没起得来时的统一回包：调用方看 code<0 + error 就能降级。 */
function refused(reason: string): { code: number; stdout: string; stderr: string; error: string } {
  return { code: -1, stdout: '', stderr: '', error: reason }
}

/** 能力自身的超时要宽于所有工具的进程超时，否则内核先杀，调用方看不到 code/stderr。 */
const TIMEOUT_GRACE_MS = 5_000

export const manifest: ManifestV2 = {
  v: 2,
  id: 'capability-query',
  roles: ['capability'],
  provides: [
    { name: 'query.list', effect: 'none' },
    { name: 'query.run', effect: 'none' },
  ],
  config: ConfigSchema,
}

export function setup(ctx: PluginContextV2): void {
  const cfg = ctx.config as Config

  const tools = new Map<string, IndexedTool>()
  for (const tool of cfg.tools) {
    if (tools.has(tool.name)) throw new Error(`查询工具重名：${tool.name}`)
    assertReadOnlyTool(tool)
    assertTemplateShape(tool)
    tools.set(tool.name, { ...tool, params: templateParams(tool.args) })
  }

  const slowest = Math.max(cfg.timeoutMs, ...[...tools.values()].map((t) => t.timeoutMs ?? 0))

  ctx.provide(
    'query.list',
    { input: z.object({}).default({}), output: z.array(ToolInfo) },
    () =>
      [...tools.values()].map((t) => ({
        name: t.name,
        description: t.description,
        params: t.params,
        verified: t.verified,
      })),
  )

  ctx.provide(
    'query.run',
    { input: RunInput, output: RunOutput, timeoutMs: slowest + TIMEOUT_GRACE_MS },
    async (input) => {
      const tool = tools.get(input.tool)
      if (!tool) {
        return refused(`未知工具：${input.tool}（可用：${[...tools.keys()].join('、')}）`)
      }
      const given = input.params ?? {}
      const missing = tool.params.filter((p) => !(given[p] ?? '').trim())
      if (missing.length) {
        return refused(`工具 ${tool.name} 缺少必填参数：${missing.join('、')}`)
      }

      let argv: string[]
      try {
        argv = renderArgs(tool.args, given)
        // 兜底：万一有占位符没被替换（参数名对不上、模板写歪），宁可拒绝也不发给 CLI。
        assertNoPlaceholders(argv)
      } catch (err) {
        return refused(`工具 ${tool.name} 的参数渲染失败：${err instanceof Error ? err.message : String(err)}`)
      }

      const max = tool.maxChars ?? cfg.maxChars
      try {
        const r = await runOnce({
          binary: tool.binary,
          args: argv,
          timeoutMs: tool.timeoutMs ?? cfg.timeoutMs,
        })
        return { code: r.code ?? -1, stdout: clip(r.stdout, max), stderr: clip(r.stderr, max) }
      } catch (err) {
        return refused(`工具 ${tool.name} 执行失败：${err instanceof Error ? err.message : String(err)}`)
      }
    },
  )
}
