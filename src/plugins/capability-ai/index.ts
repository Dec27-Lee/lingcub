/**
 * 平台中间层的 AI 分析能力：输入一条消息 + 同会话历史，输出一句中文摘要。
 *
 * 它不关心渠道是钉钉还是飞书；渠道由 source 归一成 Event，分发场景只读分析结果。
 * 模型走一次性 CLI（默认 claude），模型/命令/提示词都在 config 里换。
 */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { z } from 'zod'
import type { ManifestV2, PluginContextV2 } from '../../domain/plugin-v2.ts'
import { extractJson } from '../../plugin-kit/json.ts'
import { runClaudeOnce } from '../../plugin-kit/internal-claude.ts'
import { stripDwsMediaNotice } from '../../plugin-kit/dingtalk-text.ts'

const EventInput = z.object({
  id: z.string(),
  source: z.string(),
  externalId: z.string(),
  occurredAt: z.string(),
  actor: z.object({ id: z.string(), name: z.string().optional() }),
  channel: z.object({ kind: z.string(), id: z.string(), name: z.string().optional() }),
  text: z.string(),
})

const HistoryInput = z.object({
  id: z.string(),
  occurredAt: z.string(),
  actor: z.object({ id: z.string(), name: z.string().optional() }),
  text: z.string(),
})

/** 同一会话此前几条消息的分析结论：给模型「我已经判断过什么」，它才写得出推进/重复。 */
const PriorAnalysisInput = z.object({
  at: z.string(),
  summary: z.string(),
  points: z.array(z.string()).optional(),
  urgency: z.enum(['low', 'normal', 'high']).optional(),
})

const ConfigSchema = z
  .object({
    binary: z.string().default('claude'),
    /** 一次性调用；prompt 走 stdin，不塞命令行 */
    args: z.array(z.string()).default(['-p', '--output-format', 'text']),
    prompt: z.string().default('prompts/summarize.md'),
    /** 意图判定用的提示词：只出 intent/confidence/rationale，不做摘要 */
    routePrompt: z.string().default('prompts/route.md'),
    timeoutMs: z.number().int().positive().default(90_000),
    maxChars: z.number().int().positive().default(120),
  })
  .strict()

type Config = z.infer<typeof ConfigSchema>
type HistoryItem = z.infer<typeof HistoryInput>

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

export function buildSummaryTask(
  event: z.infer<typeof EventInput>,
  history: HistoryItem[],
  persona: string,
  priorAnalyses: z.infer<typeof PriorAnalysisInput>[] = [],
): string {
  const lines = history.map(
    (h) => `[${hhmm(h.occurredAt)}] ${h.actor.name ?? h.actor.id}：${stripDwsMediaNotice(h.text) || '（空）'}`,
  )
  return [
    persona,
    '',
    '## 同一会话的最近聊天记录（从旧到新）',
    ...(lines.length ? lines : ['（没有历史消息）']),
    '',
    ...(priorAnalyses.length
      ? [
          '## 这个会话此前几条消息的分析结论（从旧到新，供你判断是否在推进/重复）',
          ...priorAnalyses.map(
            (p) =>
              `- [${hhmm(p.at)}] ${p.summary}${p.points?.length ? `（要点：${p.points.join('；')}）` : ''}${p.urgency ? `（${p.urgency}）` : ''}`,
          ),
          '',
        ]
      : []),
    '## 当前消息',
    `发送人：${event.actor.name ?? event.actor.id}`,
    `会话：${event.channel.kind} ${event.channel.name ?? event.channel.id}`,
    `时间：${hhmm(event.occurredAt)}`,
    stripDwsMediaNotice(event.text) || '（空/媒体消息）',
  ].join('\n')
}

const AnalysisOutput = z.object({
  summary: z.string().min(1),
  points: z.array(z.string().min(1)).max(5).optional(),
  need: z.string().optional(),
  context: z.string().optional(),
  urgency: z.enum(['low', 'normal', 'high']).optional(),
  entities: z.array(z.string().min(1)).max(5).optional(),
})

/** 路由四桶与 `src/routing/intents.ts` 必须一致；这里独立声明，避免插件反向依赖内核模块的运行时。 */
const ROUTE_INTENTS = ['create-window', 'consult', 'relay', 'none'] as const

const RouteOutput = z.object({
  intent: z.enum(ROUTE_INTENTS),
  confidence: z.number().min(0).max(1),
  rationale: z.string().min(1).max(200),
})

export type ParsedRoute = { intent: (typeof ROUTE_INTENTS)[number]; confidence: number; rationale: string }

/** 解析意图判定的输出；给不出合法 JSON 就返回 undefined，由调用方决定降级。 */
export function parseRouteOutput(stdout: string): ParsedRoute | undefined {
  const parsed = RouteOutput.safeParse(extractJson(stdout))
  if (!parsed.success) return undefined
  const rationale = parsed.data.rationale.replace(/\s+/g, ' ').trim()
  if (!rationale) return undefined
  return { intent: parsed.data.intent, confidence: parsed.data.confidence, rationale: rationale.slice(0, 120) }
}

/** 意图判定的任务正文：只给当前消息，不做摘要、不带长历史（判意图不需要）。 */
export function buildRouteTask(event: z.infer<typeof EventInput>, persona: string): string {
  const body = stripDwsMediaNotice(event.text).trim()
  return [
    persona,
    '',
    '## 当前消息（只判定，不要回答）',
    `来源：${event.source}`,
    `会话：${event.channel.kind} ${event.channel.name ?? event.channel.id}`,
    `发送人：${event.actor.name ?? event.actor.id}`,
    `时间：${hhmm(event.occurredAt)}`,
    '<message>',
    body || '（空/媒体消息）',
    '</message>',
    '',
    // 模型很容易顺手把消息里的问题答了（实测两次），末尾再压一遍格式。
    '只输出一行 JSON（intent/confidence/rationale），不要回答问题、不要解释、不要清单。',
  ].join('\n')
}

const clipText = (s: string, max: number): string => {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

export function parseSummary(stdout: string, maxChars = 80): string | undefined {
  const raw = extractJson(stdout)
  const parsed = AnalysisOutput.safeParse(raw)
  if (!parsed.success) return undefined
  const text = parsed.data.summary.replace(/^["'`]+|["'`]+$/g, '').replace(/\s+/g, ' ').trim()
  if (!text) return undefined
  return text.length > maxChars ? `${text.slice(0, maxChars)}…` : text
}

export function parseAnalysis(
  stdout: string,
  maxChars = 120,
): {
  summary: string
  points?: string[]
  need?: string
  context?: string
  urgency?: 'low' | 'normal' | 'high'
  entities?: string[]
} | undefined {
  const summary = parseSummary(stdout, maxChars)
  const parsed = AnalysisOutput.safeParse(extractJson(stdout))
  if (!summary || !parsed.success) return undefined
  const points = parsed.data.points?.map((x) => clipText(x, 60)).filter(Boolean)
  const need = parsed.data.need ? clipText(parsed.data.need, 60) : undefined
  const context = parsed.data.context ? clipText(parsed.data.context, 40) : undefined
  return {
    summary,
    ...(points?.length ? { points } : {}),
    ...(need ? { need } : {}),
    ...(context ? { context } : {}),
    urgency: parsed.data.urgency,
    entities: parsed.data.entities,
  }
}

export const manifest: ManifestV2 = {
  v: 2,
  id: 'capability-ai',
  roles: ['capability'],
  provides: [
    { name: 'ai.summarize', effect: 'none' },
    { name: 'ai.route', effect: 'none' },
    { name: 'ai.ask', effect: 'none' },
  ],
  config: ConfigSchema,
}

export function setup(ctx: PluginContextV2): void {
  const cfg = ctx.config as Config
  let persona = ''
  let routePersona = ''

  ctx.provide(
    'ai.summarize',
    {
      input: z.object({
        event: EventInput,
        history: z.array(HistoryInput).default([]),
        priorAnalyses: z.array(PriorAnalysisInput).default([]),
      }),
      output: z.object({
        summary: z.string(),
        points: z.array(z.string()).optional(),
        need: z.string().optional(),
        context: z.string().optional(),
        urgency: z.enum(['low', 'normal', 'high']).optional(),
        entities: z.array(z.string()).optional(),
        model: z.string(),
      }),
      timeoutMs: cfg.timeoutMs,
    },
    async (input) => {
      persona ||= readFileSync(resolve(cfg.prompt), 'utf8')
      const task = buildSummaryTask(input.event, input.history ?? [], persona, input.priorAnalyses ?? [])
      // 走 runClaudeOnce：给这次调用带上 `--session-id` 并登记成平台内部会话，
      // 否则它会被执行器当成「用户开的终端窗口」接进飞书。
      const r = await runClaudeOnce({
        binary: cfg.binary,
        args: cfg.args,
        input: task,
        timeoutMs: cfg.timeoutMs,
        purpose: 'analyze',
      })
      if (r.code !== 0) {
        throw new Error(`摘要模型退出码 ${r.code ?? 'null'}：${r.stderr.trim().slice(0, 300)}`)
      }
      const analysis = parseAnalysis(r.stdout, cfg.maxChars)
      if (!analysis) throw new Error(`摘要模型输出无有效 JSON：${r.stdout.trim().slice(0, 300)}`)
      return { ...analysis, model: cfg.binary }
    },
  )

  ctx.provide(
    'ai.route',
    {
      input: z.object({ event: EventInput }),
      output: z.object({
        intent: z.enum(ROUTE_INTENTS),
        confidence: z.number(),
        rationale: z.string(),
        model: z.string(),
      }),
      timeoutMs: cfg.timeoutMs,
    },
    async (input) => {
      routePersona ||= readFileSync(resolve(cfg.routePrompt), 'utf8')
      const task = buildRouteTask(input.event, routePersona)
      const r = await runClaudeOnce({
        binary: cfg.binary,
        args: cfg.args,
        input: task,
        timeoutMs: cfg.timeoutMs,
        purpose: 'route',
      })
      if (r.code !== 0) {
        throw new Error(`意图模型退出码 ${r.code ?? 'null'}：${r.stderr.trim().slice(0, 300)}`)
      }
      const route = parseRouteOutput(r.stdout)
      if (!route) throw new Error(`意图模型输出无有效 JSON：${r.stdout.trim().slice(0, 300)}`)
      return { ...route, model: cfg.binary }
    },
  )

  // 一次性问答：调用方给什么提示词就喂什么（不加人设、不套模板），原样进 stdin。
  ctx.provide(
    'ai.ask',
    {
      input: z.object({ task: z.string().min(1), timeoutMs: z.number().int().positive().optional() }),
      output: z.object({ text: z.string() }),
      timeoutMs: cfg.timeoutMs + 5_000,
    },
    async (input) => {
      // 调用方可以要求更长/更短，但不能超过配置上限：能力自身的超时闸在 cfg.timeoutMs 上。
      const timeoutMs = Math.min(input.timeoutMs ?? cfg.timeoutMs, cfg.timeoutMs)
      const r = await runClaudeOnce({
        binary: cfg.binary,
        args: cfg.args,
        input: input.task,
        timeoutMs,
        purpose: 'ask',
      })
      if (r.code !== 0) {
        throw new Error(`一次性模型退出码 ${r.code ?? 'null'}：${r.stderr.trim().slice(0, 300)}`)
      }
      return { text: r.stdout.trim() }
    },
  )
}
