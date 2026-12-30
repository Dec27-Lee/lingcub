/**
 * 咨询出口：分发层判成 consult 的消息，取上下文 → 两段式检索 → 模型答复 → 回私聊。
 *
 * 只读：不开执行器会话、不写文档、不发飞书以外的地方；取数只走 `query.run`，
 * 插件自己不认识 lark-cli / dws（平台命令是能力层的事实，改命令不该动场景）。
 *
 * 两条硬约束写在这里，改代码前先读：
 *   1. 不许静默。任何一步坏掉（能力缺失、模型报错、超时）都要回一句原因——用户发完消息
 *      收不到任何回复，只会以为消息丢了。
 *   2. 能降级就降级。上下文读不到、检索计划不是合法 JSON、某条检索失败，都仍然回答。
 */

import { z } from 'zod'
import type { ManifestV2, PluginContextV2 } from '../../domain/plugin-v2.ts'
import type { Event } from '../../domain/types.ts'
import { extractJson } from '../../plugin-kit/json.ts'

/** 路由里「咨询」这个桶。与 `plugin-kit/intents.ts` 的 ROUTE_INTENTS 同值，插件不反向依赖路由模块。 */
const CONSULT = 'consult'

/** 这个出口接两种意图：consult（要查要答）与 none（纯闲聊，回一句）。 */
type ConsultIntent = 'consult' | 'none'

/** 每轮问答记一条，供下一轮读回来当多轮上下文（`state.history.fetch` 里没有我们自己的回答）。 */
const TURN_KIND = 'consult.turn'

interface ConsultTurn {
  chatId: string
  question: string
  answer: string
  at: string
}

/** 检索计划的硬上限：再多条模型也只是在猜，检索成本却线性涨。 */
const PLAN_LIMIT = 3

/** 单条检索结果喂给模型的字数上限。 */
const RESULT_CHARS = 800

/** 失败原因回给用户时的字数上限（长堆栈对用户没有信息量）。 */
const ERROR_CHARS = 200

export const ConfigSchema = z
  .object({
    enabled: z.boolean().default(true),
    /** 回复渠道：咨询只回飞书（钉钉侧还没有回私聊出口）。 */
    channel: z.string().min(1).default('feishu'),
    /** 检索计划最多几条；模型多给的一律截掉。 */
    maxQueries: z.number().int().min(0).max(PLAN_LIMIT).default(PLAN_LIMIT),
    /** 答复字数上限；超出截断并在结尾写「回『全文』看完整内容」。 */
    maxChars: z.number().int().positive().default(1500),
    /** 单次能力调用的超时（取上下文 / 每条检索 / 每次模型调用各算一次）。 */
    timeoutMs: z.number().int().positive().default(100_000),
    /** 同会话历史条数（state.history.fetch）。 */
    historyLimit: z.number().int().positive().max(100).default(20),
    /** 历史分析结论条数（state.analysis.recent）。 */
    analysisLimit: z.number().int().positive().max(20).default(5),
    /** 排队上限：同一时刻只跑 1 条咨询，超出的排队，再超的直接回「前面还有 X 条在查」。 */
    queueLimit: z.number().int().nonnegative().default(3),
    /** 可检索工具清单，写进提示词让模型只从这里挑；空 = 启动后从 query.list 现取。 */
    tools: z.array(z.string().min(1)).default([]),
    /**
     * 资源清单工具：检索参数里的「具体 ID」从这里拿（如钉钉群的 openConversationId）。
     * 不预先取的话，模型只能编 ID，每条检索都会被 CLI 拒掉——那还不如不查。
     */
    contextTools: z.array(z.string().min(1)).default(['dingtalk.chat-list', 'feishu.chat-list']),
  /** 每条资源清单截断长度（会话列表可能很长）。 */
  contextChars: z.number().int().positive().default(3000),
  /**
   * 判成 none（打招呼、纯知会、闲聊）也回一句。
   * 口径来自负责人：机器人不回话像坏了；回一句由模型自己组织的短话，成本是每条多一次模型调用。
   * 想要「只干有活的」把它关掉即可（openOnMessage 那种级别的开关，不需要改代码）。
   */
  replyToNone: z.boolean().default(true),
  /** 闲聊回一句的字数上限：越短越好。 */
  noneMaxChars: z.number().int().positive().max(500).default(120),
  /**
   * 记住几轮「他说了什么 + 我答了什么」。
   *
   * 动机（2026-11-14 实测）：`state.history.fetch` 只返回**入站消息**，机器人的回答不在里面，
   * 于是模型每轮都像第一次说话——用户说「你前面不是还劝我」，它根本不知道自己说过什么。
   * 现在每轮把问答写进事件史，下一轮读回来。
   */
  turnLimit: z.number().int().min(0).max(20).default(6),
  /** 回看多少小时内的问答（默认 24 小时，够覆盖一次连续对话）。 */
  turnLookbackHours: z.number().positive().default(24),
  })
  .strict()

export type ConsultConfig = z.infer<typeof ConfigSchema>

export const manifest: ManifestV2 = {
  v: 2,
  id: 'scenario-consult',
  roles: ['scenario'],
  on: ['distribution.decided'],
  wants: [
    'state.history.fetch',
    'state.analysis.recent',
    'ai.ask',
    'query.list',
    'query.run',
    'notify.reply',
    'event.query',
  ],
  config: ConfigSchema,
}

/** 分发事件里本场景用到的部分：事件本身 + 意图（其余出口不归这里管）。 */
export interface ConsultPayload {
  event: Event
  route?: { intent?: string }
}

/** 一条检索计划。why 只进日志与提示词，不参与判定。 */
export interface PlanItem {
  tool: string
  params: Record<string, string>
  why: string
}

/** 一条检索的执行结果；ok=false 时 output 写「工具不可用：…」。 */
export interface QueryOutcome {
  tool: string
  why: string
  ok: boolean
  code: number
  output: string
}

/** 取到的上下文。degraded 记录哪些能力没读到，既进日志也告诉模型「别当成没有」。 */
export interface ConsultContext {
  history: { at: string; who: string; text: string }[]
  analyses: string[]
  degraded: string[]
}

const PlanItemSchema = z
  .object({
    tool: z.string().min(1),
    params: z.record(z.unknown()).optional(),
    why: z.string().optional(),
  })
  .passthrough()

const PlanSchema = z.object({ queries: z.array(z.unknown()) }).passthrough()

function errText(err: unknown): string {
  const s = err instanceof Error ? err.message : String(err)
  return s.replace(/\s+/g, ' ').trim().slice(0, ERROR_CHARS) || '未知错误'
}

function hhmm(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d)
  return `${parts.find((p) => p.type === 'hour')?.value ?? ''}:${parts.find((p) => p.type === 'minute')?.value ?? ''}`
}

const clip = (s: string, max: number): string => {
  const t = String(s ?? '').trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

/**
 * query.run 的 params 只收字符串：数字/布尔转成字符串，对象与数组直接丢掉
 * （模板里一处只放一个标量，嵌套结构填不进去，留着只会让整条检索被参数校验挡下）。
 */
export function toQueryParams(raw: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw ?? {})) {
    if (typeof v === 'string') out[k] = v
    else if (typeof v === 'number' || typeof v === 'boolean') out[k] = String(v)
  }
  return out
}

/**
 * 解析模型给的检索计划。给不出合法 JSON（或一条都没有）返回 undefined，
 * 由调用方降级成「不检索、直接回答」——**不报错给用户**，检索只是加分项。
 */
export function parseQueryPlan(text: string, maxQueries = PLAN_LIMIT): PlanItem[] | undefined {
  const parsed = PlanSchema.safeParse(extractJson(String(text ?? '')))
  if (!parsed.success) return undefined
  const items: PlanItem[] = []
  for (const raw of parsed.data.queries) {
    const q = PlanItemSchema.safeParse(raw)
    if (!q.success) continue
    const tool = q.data.tool.trim()
    if (!tool) continue
    items.push({ tool, params: toQueryParams(q.data.params ?? {}), why: (q.data.why ?? '').trim() })
    if (items.length >= Math.max(0, maxQueries)) break
  }
  return items.length ? items : undefined
}

/**
 * 超长截断：正文截到 maxChars，末尾补一句「回『全文』看完整内容」。
 * N 是**比上限多出来的字数**（原文比上限长多少），不是原文总字数——
 * 用户关心的是自己这次少看了多少。
 */
export function clipAnswer(text: string, maxChars: number): string {
  const body = String(text ?? '').trim()
  if (body.length <= maxChars) return body
  return `${body.slice(0, maxChars)}\n\n（超出 ${body.length - maxChars} 字，回『全文』看完整内容）`
}

const PLAN_PERSONA = [
  '你是幺幺零的检索规划器。只输出一个 JSON 对象，不要解释、不要代码块围栏。',
  '判断回答用户这句话需要读哪些数据，最多 3 条检索。',
  '格式：{"queries":[{"tool":"<工具名>","params":{},"why":"<为什么读它>"}]}',
  '规则：',
  '- 闲聊、寒暄、让你解释一个概念、你自己就知道的事 → 输出 {"queries":[]}。',
  '- tool 拿不准就别写这条；宁可不查，也不要编一个工具名。',
  '- params 只放筛选条件（会话 id、关键词、时间范围），不要放账号、身份、输出格式。',
  '- params 的值一律写成字符串（条数也写 "20"），不要塞对象或数组。',
].join('\n')

/** 第一段：提示词里带上当前消息与上下文，让模型自己判断「要不要查、查什么」。 */
export function buildPlanTask(input: {
  event: Event
  context: ConsultContext
  tools: string[]
  resources?: { tool: string; output: string }[]
}): string {
  const { event, context, tools, resources } = input
  const lines = [PLAN_PERSONA, '', '## 当前消息', `发送人：${event.actor.name ?? event.actor.id}`, `时间：${hhmm(event.occurredAt)}`, event.text.trim() || '（空消息）']
  if (tools.length) lines.push('', '## 可用的检索工具（只从这里挑）', ...tools.map((t) => `- ${t}`))
  // 具体 ID 只能从这里复制：模型不知道钉钉的 openConversationId，也不该自己编
  if (resources?.length) {
    lines.push('', '## 可用的真实 ID（检索参数里的 ID 必须从这里原样复制，不要自己编）')
    for (const r of resources) lines.push(`### ${r.tool}`, r.output)
  }
  if (context.history.length) {
    lines.push('', '## 同一会话最近聊天（从旧到新）', ...context.history.map((h) => `[${hhmm(h.at)}] ${h.who}：${h.text || '（空）'}`))
  }
  return lines.join('\n')
}

/** 第二段：当前消息 + 最近上下文 + 检索结果，一次性交给模型写中文答复。 */
/**
 * 闲聊（intent=none）的回应：不查东西、不装作知道没说的事，就自然回一句。
 * 与 `buildAnswerTask` 的区别是**没有检索结果**，也就没有「资料」段落可依托。
 */
export function buildChatTask(input: {
  event: Event
  context: ConsultContext
  maxChars: number
  turns?: ConsultTurn[]
}): string {
  const { event, context, maxChars, turns } = input
  const lines = [
    '你是幺幺零，用户在飞书私聊里跟你说话。这条不需要查资料、也不需要干活，你就自然回一句。',
    `要求：中文；${maxChars} 字以内，能一句就别两句；口语，不要敬语堆砌；不要提「检索」「分析」「模型」这些实现词；不知道就说不知道，别编。`,
    '',
    '## 他说的话',
    `发送人：${event.actor.name ?? event.actor.id}`,
    event.text.trim() || '（空消息）',
  ]
  if (context.history.length) {
    lines.push('', '## 同一会话最近聊天（从旧到新，只用来判断语气和指代）')
    for (const h of context.history.slice(-6)) lines.push(`${h.who}：${h.text || '（空）'}`)
  }
  if (turns?.length) {
    lines.push('', '## 你之前和他说过的话（从旧到新；他说的「你前面说过」指的就是这些）')
    for (const t of turns) lines.push(`他：${t.question}`, `你：${t.answer}`, '')
  }
  return lines.join('\n')
}

export function buildAnswerTask(input: {
  event: Event
  context: ConsultContext
  results: QueryOutcome[]
  maxChars: number
  turns?: ConsultTurn[]
}): string {
  const { event, context, results, maxChars, turns } = input
  const lines = [
    '你是幺幺零，用户在飞书私聊里发来一句话，你直接回答他。',
    '要求：中文；先给结论，再给依据；不确定就说不确定；不要编数字；不要提「检索」「工具」「模型」这些实现词。',
    `篇幅：${maxChars} 字以内，能一句说清就别写三段。`,
    '',
    '## 当前消息',
    `发送人：${event.actor.name ?? event.actor.id}`,
    `时间：${hhmm(event.occurredAt)}`,
    event.text.trim() || '（空消息）',
    '',
    '## 同一会话最近聊天（从旧到新，供你判断上下文；可能为空）',
    ...(context.history.length ? context.history.map((h) => `[${hhmm(h.at)}] ${h.who}：${h.text || '（空）'}`) : ['（没有历史消息）']),
  ]
  if (context.analyses.length) {
    lines.push('', '## 这个会话此前几条消息的分析结论', ...context.analyses.map((a) => `- ${a}`))
  }
  if (turns?.length) {
    lines.push('', '## 你之前和他说过的话（从旧到新；他说的「你前面说过」指的就是这些）')
    for (const t of turns) lines.push(`他：${t.question}`, `你：${t.answer}`, '')
  }
  if (context.degraded.length) {
    lines.push('', '## 读不到的东西（这些不是「没有」，是没取到）', ...context.degraded.map((d) => `- ${d}`))
  }
  lines.push('', '## 检索到的资料（可能为空；标「工具不可用」的条目没有内容）')
  if (!results.length) {
    lines.push('（没有检索结果）')
  } else {
    results.forEach((r, i) => {
      lines.push(`### ${i + 1}. tool=${r.tool}${r.why ? ` — ${r.why}` : ''}`)
      lines.push(r.output || '（没有输出）')
    })
  }
  return lines.join('\n')
}

/** 能力调用的兜底超时：不低于能力自带超时都会卡住整条队列。 */
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} 超时（${ms}ms）`)), ms)
    if (typeof timer === 'object' && 'unref' in timer) timer.unref()
  })
  return Promise.race([p, timeout]).finally(() => {
    if (timer) clearTimeout(timer)
  })
}

export function setup(ctx: PluginContextV2): void {
  const cfg = ctx.config as ConsultConfig

  /** 回私聊：chatId 就是事件所在会话（p2p 时即那个 oc_…），messageId 优先回到根消息。 */
  const reply = async (event: Event, text: string, tag: string): Promise<void> => {
    if (!ctx.has('notify.reply')) {
      ctx.log('error', `缺少 notify.reply，咨询结果发不出去：${event.id}`)
      return
    }
    await ctx.submit(
      'notify.reply',
      {
        target: {
          channel: cfg.channel,
          chatId: event.channel.id,
          // 私聊：引用你那条消息让人看得出回的是哪句，但**不进话题流**（inThread:false）；
          // 群/话题：维持原来的「回到根消息所在话题」。
          messageId: event.rootId ?? event.externalId,
          ...(event.channel.kind === 'dm' ? { inThread: false } : {}),
        },
        text,
      },
      `consult:${event.id}:${tag}`,
      { eventId: event.id },
    )
  }

  const replyQuietly = async (event: Event, text: string, tag: string): Promise<void> => {
    try {
      await reply(event, text, tag)
    } catch (err) {
      ctx.log('error', `咨询回执发送失败 ${event.id}（${tag}）：${errText(err)}`)
    }
  }

  const ask = async (task: string): Promise<string> => {
    const r = await withTimeout(
      ctx.call<unknown>('ai.ask', { task, timeoutMs: cfg.timeoutMs }),
      cfg.timeoutMs,
      'ai.ask',
    )
    const raw = typeof r === 'string' ? r : (r as { text?: unknown } | null)?.text
    const text = typeof raw === 'string' ? raw.trim() : ''
    if (!text) throw new Error('模型返回空内容')
    return text
  }

  /**
   * 可检索工具清单：配置里写了就用配置，没写就问 query.list。
   * 模型不知道有哪些工具就只能编名字，每条都会被 query.run 拒掉——清单是检索跑得通的前提。
   */
  let toolLines: string[] | null = null
  const toolsForPrompt = async (): Promise<string[]> => {
    if (cfg.tools.length) return cfg.tools
    if (toolLines) return toolLines
    if (!ctx.has('query.list')) return []
    try {
      const list = await withTimeout(ctx.call<unknown>('query.list', {}), cfg.timeoutMs, 'query.list')
      toolLines = (Array.isArray(list) ? list : []).flatMap((t) => {
        const tool = t as { name?: unknown; description?: unknown; params?: unknown }
        if (typeof tool.name !== 'string' || !tool.name) return []
        const params = Array.isArray(tool.params) ? tool.params.filter((p): p is string => typeof p === 'string') : []
        const desc = typeof tool.description === 'string' ? tool.description.replace(/\s+/g, ' ').trim() : ''
        const needs = params.length ? `（必填：${params.join('、')}）` : ''
        return [`${tool.name}${desc ? ` — ${clip(desc, 200)}` : ''}${needs}`]
      })
      return toolLines
    } catch (err) {
      ctx.log('warn', `查询工具清单取不到，检索计划只能靠模型猜：${errText(err)}`)
      return []
    }
  }

  /** 上下文：两个能力各自可缺可错，缺一个不影响另一个，也不影响回答。 */
  const collectContext = async (event: Event): Promise<ConsultContext> => {
    const context: ConsultContext = { history: [], analyses: [], degraded: [] }
    const before = event.occurredAt

    if (!ctx.has('state.history.fetch')) {
      context.degraded.push('历史消息能力（state.history.fetch）未注册')
    } else {
      try {
        const r = await withTimeout(
          ctx.call<{ items?: { actor?: { id?: string; name?: string }; text?: string; occurredAt?: string }[] }>(
            'state.history.fetch',
            { source: event.source, channelId: event.channel.id, before, limit: cfg.historyLimit },
          ),
          cfg.timeoutMs,
          'state.history.fetch',
        )
        context.history = (r?.items ?? []).map((it) => ({
          at: it.occurredAt ?? '',
          who: it.actor?.name ?? it.actor?.id ?? '未知',
          text: clip(it.text ?? '', cfg.maxChars),
        }))
      } catch (err) {
        context.degraded.push(`历史消息读取失败：${errText(err)}`)
        ctx.log('warn', `咨询取历史失败 ${event.id}：${errText(err)}`)
      }
    }

    if (!ctx.has('state.analysis.recent')) {
      context.degraded.push('历史分析能力（state.analysis.recent）未注册')
    } else {
      try {
        const r = await withTimeout(
          ctx.call<{ items?: { at?: string; summary?: string; points?: string[] }[] }>('state.analysis.recent', {
            channelId: event.channel.id,
            before,
            limit: cfg.analysisLimit,
          }),
          cfg.timeoutMs,
          'state.analysis.recent',
        )
        context.analyses = (r?.items ?? []).map(
          (it) =>
            `[${hhmm(it.at ?? '')}] ${it.summary ?? ''}${it.points?.length ? `（要点：${it.points.join('；')}）` : ''}`,
        )
      } catch (err) {
        context.degraded.push(`历史分析读取失败：${errText(err)}`)
        ctx.log('warn', `咨询取分析失败 ${event.id}：${errText(err)}`)
      }
    }

    return context
  }

  /** 逐条检索：一条失败只标「工具不可用」，不中断其它条，也不中断回答。 */
  const runQueries = async (plan: PlanItem[], eventId: string): Promise<QueryOutcome[]> => {
    const out: QueryOutcome[] = []
    for (const item of plan) {
      if (!ctx.has('query.run')) {
        out.push({ tool: item.tool, why: item.why, ok: false, code: -1, output: '工具不可用：query.run 能力未注册' })
        continue
      }
      try {
        const r = await withTimeout(
          ctx.call<{ code?: unknown; stdout?: unknown; stderr?: unknown; error?: unknown }>('query.run', {
            tool: item.tool,
            params: item.params,
          }),
          cfg.timeoutMs,
          `query.run ${item.tool}`,
        )
        const code = typeof r?.code === 'number' ? r.code : 0
        const stdout = typeof r?.stdout === 'string' ? r.stdout : ''
        const stderr = typeof r?.stderr === 'string' ? r.stderr : ''
        // error 是能力层「没跑起来」的理由（未知工具/缺参数/超时），比空的 stderr 有用得多。
        const error = typeof r?.error === 'string' ? r.error : ''
        out.push({
          tool: item.tool,
          why: item.why,
          ok: code === 0,
          code,
          output:
            code === 0
              ? clip(stdout, RESULT_CHARS)
              : `工具不可用（code=${code}）：${clip(error || stderr || stdout, RESULT_CHARS)}`,
        })
      } catch (err) {
        out.push({ tool: item.tool, why: item.why, ok: false, code: -1, output: `工具不可用：${errText(err)}` })
        ctx.log('warn', `咨询检索失败 ${eventId} / ${item.tool}：${errText(err)}`)
      }
    }
    return out
  }

  /**
   * 资源清单：把「具体 ID 从哪来」先取好塞进提示词。
   *
   * 实测动机：钉钉读群历史要 `openConversationId`（形如 `cidkgE/hW5…`），模型凭空编不出来；
   * 会话清单由 `dingtalk.chat-list` / `feishu.chat-list` 现取，模型只需要照着复制。
   * 取不到不算错——降级成「没有 ID 清单」，检索计划自然会落空，但答复照常。
   */
  /** 各工具的必填参数：资源清单类工具也要按 schema 填参，否则 `query.run` 直接拒（实测 feishu.chat-list 要 limit）。 */
  let toolParams: Map<string, string[]> | null = null
  const paramsOf = async (tool: string): Promise<string[] | undefined> => {
    if (!ctx.has('query.list')) return undefined
    if (!toolParams) {
      try {
        const list = await withTimeout(ctx.call<unknown>('query.list', {}), cfg.timeoutMs, 'query.list')
        toolParams = new Map(
          (Array.isArray(list) ? list : []).flatMap((t) => {
            const o = t as { name?: unknown; params?: unknown }
            if (typeof o.name !== 'string' || !o.name) return []
            const ps = Array.isArray(o.params) ? o.params.filter((p): p is string => typeof p === 'string') : []
            return [[o.name, ps] as [string, string[]]]
          }),
        )
      } catch (err) {
        ctx.log('warn', `资源清单拿不到工具参数表：${errText(err)}`)
        return undefined
      }
    }
    return toolParams.get(tool)
  }

  const collectResources = async (): Promise<{ tool: string; output: string }[]> => {
    if (!cfg.contextTools.length || !ctx.has('query.run')) return []
    const out: { tool: string; output: string }[] = []
    for (const tool of cfg.contextTools) {
      try {
        const params = await paramsOf(tool)
        if (params === undefined) {
          ctx.log('warn', `资源清单跳过 ${tool}：工具表里没有这条`)
          continue
        }
        // 只认识 limit：其余必填参数是具体 ID，本来就该由别的途径给，不在这里瞎猜
        const filled: Record<string, string> = {}
        const unknown = params.filter((p) => {
          if (p === 'limit') {
            filled.limit = '10'
            return false
          }
          return true
        })
        if (unknown.length) {
          ctx.log('warn', `资源清单跳过 ${tool}：不知道 ${unknown.join('、')} 该填什么`)
          continue
        }
        const r = await withTimeout(
          ctx.call<{ code?: unknown; stdout?: unknown; error?: unknown }>('query.run', { tool, params: filled }),
          cfg.timeoutMs,
          `query.run ${tool}`,
        )
        const code = typeof r?.code === 'number' ? r.code : -1
        const stdout = typeof r?.stdout === 'string' ? r.stdout : ''
        if (code === 0 && stdout.trim()) out.push({ tool, output: clip(stdout, cfg.contextChars) })
        else ctx.log('warn', `咨询资源清单没取到（${tool}）：${typeof r?.error === 'string' ? r.error : `code=${code}`}`)
      } catch (err) {
        ctx.log('warn', `咨询资源清单失败（${tool}）：${errText(err)}`)
      }
    }
    return out
  }

  /**
   * 读回最近几轮问答：`state.history.fetch` 只有入站消息，我们自己的回答得靠事件史。
   * 读不到不算错（降级成没有多轮上下文），绝不能让回复因此失败。
   */
  const recentTurns = async (chatId: string): Promise<ConsultTurn[]> => {
    if (cfg.turnLimit <= 0 || !ctx.has('event.query')) return []
    const to = new Date()
    const from = new Date(to.getTime() - cfg.turnLookbackHours * 3600_000)
    try {
      const rows = await withTimeout(
        ctx.call<{ seq: number; payload: unknown }[]>('event.query', {
          from: from.toISOString(),
          to: to.toISOString(),
          kinds: [TURN_KIND],
          limit: 200,
        }),
        cfg.timeoutMs,
        'event.query',
      )
      return (Array.isArray(rows) ? rows : [])
        .map((r) => r.payload as Partial<ConsultTurn> | undefined)
        .filter((t): t is ConsultTurn => Boolean(t && t.chatId === chatId && t.answer))
        .slice(-cfg.turnLimit)
    } catch (err) {
      ctx.log('warn', `读回多轮问答失败（当没有）：${errText(err)}`)
      return []
    }
  }

  /** 记一条「他说了什么 + 我答了什么」，供下一轮读回。写不进去也不影响回复。 */
  const remember = (event: Event, answerText: string): void => {
    if (cfg.turnLimit <= 0) return
    try {
      const turn: ConsultTurn = {
        chatId: event.channel.id,
        question: (event.text ?? '').slice(0, 500),
        answer: answerText.slice(0, 1500),
        at: new Date().toISOString(),
      }
      ctx.emit(TURN_KIND, turn, { id: `consult-turn:${event.id}`, subject: event.channel.id })
    } catch (err) {
      ctx.log('warn', `记多轮问答失败（不影响回复）：${errText(err)}`)
    }
  }

  const answer = async (event: Event, intent: ConsultIntent): Promise<void> => {
    if (!ctx.has('ai.ask')) {
      await replyQuietly(event, '咨询失败：AI 能力（ai.ask）没注册，这条答不了。', 'fail')
      return
    }

    const context = await collectContext(event)
    const turns = await recentTurns(event.channel.id)

    // 闲聊/纯知会：不检索，让模型自己说一句就完事
    if (intent === 'none') {
      try {
        const text = await ask(buildChatTask({ event, context, maxChars: cfg.noneMaxChars, turns }))
        await replyQuietly(event, clipAnswer(text, cfg.noneMaxChars), 'chat')
        remember(event, clipAnswer(text, cfg.noneMaxChars))
        ctx.log('info', `闲聊回复 ${event.id}：${text.length} 字（意图 none）`)
      } catch (err) {
        // 闲聊回不出来不是大事：记一条 warn，不打扰用户
        ctx.log('warn', `闲聊回复失败 ${event.id}：${errText(err)}`)
      }
      return
    }

    // 第一段：检索计划。解析不出来、模型报错、超时 —— 一律跳过检索直接回答。
    let results: QueryOutcome[] = []
    try {
      const planText = await ask(
        buildPlanTask({ event, context, tools: await toolsForPrompt(), resources: await collectResources() }),
      )
      const plan = parseQueryPlan(planText, cfg.maxQueries)
      if (plan) results = await runQueries(plan, event.id)
      else ctx.log('warn', `咨询检索计划不可解析，跳过检索：${event.id}`)
    } catch (err) {
      ctx.log('warn', `咨询检索计划失败，跳过检索：${event.id} — ${errText(err)}`)
    }

    // 第二段：答复。这一段失败就没内容可回了，必须把原因说出来。
    let text: string
    try {
      text = await ask(buildAnswerTask({ event, context, results, maxChars: cfg.maxChars, turns }))
    } catch (err) {
      await replyQuietly(event, `咨询失败：模型没答上来（${errText(err)}）。稍后再发一次我重查。`, 'fail')
      return
    }

    await replyQuietly(event, clipAnswer(text, cfg.maxChars), 'answer')
    remember(event, clipAnswer(text, cfg.maxChars))
    ctx.log(
      'info',
      `咨询答复 ${event.id}：检索 ${results.length} 条（失败 ${results.filter((r) => !r.ok).length}），` +
        `上下文 ${context.history.length} 条 / 降级 ${context.degraded.length} 项，答复 ${text.length} 字`,
    )
  }

  // 并发闸：同一时刻最多跑 1 条咨询。事件处理有超时，所以这里只排队、后台跑，handler 立刻返回。
  let running = false
  const queue: { event: Event; intent: ConsultIntent }[] = []

  const pump = async (): Promise<void> => {
    if (running) return
    running = true
    try {
      for (;;) {
        const next = queue.shift()
        if (!next) break
        try {
          await answer(next.event, next.intent)
        } catch (err) {
          ctx.log('error', `咨询作业异常 ${next.event.id}：${errText(err)}`)
          await replyQuietly(next.event, `咨询失败：${errText(err)}。`, 'fail')
        }
      }
    } finally {
      running = false
    }
  }

  const enqueue = (event: Event, intent: ConsultIntent): void => {
    const ahead = (running ? 1 : 0) + queue.length
    if (ahead > 0 && queue.length >= cfg.queueLimit) {
      ctx.log('warn', `咨询排队已满（前面 ${ahead} 条），丢弃 ${event.id}`)
      void replyQuietly(event, `前面还有 ${ahead} 条在查，这条先不排了，过会儿再发。`, 'busy')
      return
    }
    queue.push({ event, intent })
    if (ahead > 0) void replyQuietly(event, `前面还有 ${ahead} 条在查，查完就回你。`, 'queued')
    void pump()
  }

  ctx.on('distribution.decided', (e) => {
    if (!cfg.enabled) return
    const p = e.payload as ConsultPayload
    const intent = p?.route?.intent
    // consult 归这里；none（打招呼/闲聊）按 replyToNone 决定要不要也让这个出口回一句。
    // 建窗、代发不归这个出口管。
    const mine = intent === CONSULT || (intent === 'none' && cfg.replyToNone)
    if (!mine) return
    if (!p.event) return
    enqueue(p.event, intent as ConsultIntent)
  })
}
