/**
 * 意图规则表：把「这条消息要做什么」压成四个桶，供路由层查表。
 *
 * 与 `rules.yaml` 的分工：`rules.yaml` 服务旧 Pipeline（判 dev-request/bug/… 再派工），
 * 本表服务 v2 路由层（判 create-window/consult/relay/none 再选出口）。两张表都遵守
 * 「首个命中即停」：不叠加、不 fallthrough，避免多条规则组合出意外结论。
 *
 * 谓词之间是 AND；未知键在加载期报错（拼错字段不能静默失效）。
 */

import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import { z } from 'zod'
import type { Event } from '../domain/types.ts'
import { assertValid } from '../kernel/config.ts'

/** 路由四桶：建窗 / 咨询 / 代发 / 无动作。 */
export const ROUTE_INTENTS = ['create-window', 'consult', 'relay', 'none'] as const
export type RouteIntent = (typeof ROUTE_INTENTS)[number]

const CHANNEL_KINDS = ['dm', 'group', 'doc', 'task'] as const

const PredicateSchema = z
  .object({
    /** 事件来源插件 id，如 source-feishu-im / source-dingtalk。这是「公共规则」的关键：同一张表服务多个渠道。 */
    sources: z.array(z.string().min(1)).min(1).optional(),
    channelKinds: z.array(z.enum(CHANNEL_KINDS)).min(1).optional(),
    atMe: z.boolean().optional(),
    /**
     * 是不是「新话题的第一条消息」：有 threadId、没有 rootId。
     * 话题群里每个新话题都是一个 thread 的根；话题内的回复带 rootId，普通群消息两者都没有。
     */
    threadRoot: z.boolean().optional(),
    textMatches: z.string().min(1).optional(),
    always: z.literal(true).optional(),
  })
  .strict()
  .refine((p) => Object.keys(p).length > 0, { message: '规则至少要有一个谓词' })

const ThenSchema = z
  .object({
    intent: z.enum(ROUTE_INTENTS),
    confidence: z.number().min(0).max(1),
    /** 给人看的一句话，写进决策记录，便于回放时解释「为什么这么判」。 */
    note: z.string().min(1).optional(),
  })
  .strict()

const RuleSchema = z.object({ id: z.string().min(1), when: PredicateSchema, then: ThenSchema }).strict()
const RulesetSchema = z.object({ rules: z.array(RuleSchema) }).strict()

export type IntentPredicate = z.infer<typeof PredicateSchema>
export type IntentRule = z.infer<typeof RuleSchema>

export interface IntentRuleset {
  readonly rules: readonly IntentRule[]
}

export interface RouteDecision {
  intent: RouteIntent
  confidence: number
  byRule?: string
  note?: string
}

export function loadIntentRules(path: string): IntentRuleset {
  const data = assertValid(RulesetSchema, parse(readFileSync(path, 'utf8')), path)
  const ids = new Set<string>()
  for (const rule of data.rules) {
    if (ids.has(rule.id)) throw new Error(`${path}: 规则 id 重复：${rule.id}`)
    ids.add(rule.id)
    const re = rule.when.textMatches
    if (re !== undefined) {
      try {
        new RegExp(re, 'i')
      } catch {
        throw new Error(`${path}: 规则 ${rule.id} 的 textMatches 不是合法正则：${re}`)
      }
    }
  }
  return { rules: data.rules }
}

function matches(p: IntentPredicate, e: Event): boolean {
  if (p.sources !== undefined && !p.sources.includes(e.source)) return false
  if (p.channelKinds !== undefined && !p.channelKinds.includes(e.channel.kind)) return false
  if (p.atMe !== undefined && (e.atMe ?? false) !== p.atMe) return false
  if (p.threadRoot !== undefined && (Boolean(e.threadId) && e.rootId === undefined) !== p.threadRoot) return false
  if (p.textMatches !== undefined && !new RegExp(p.textMatches, 'i').test(e.text)) return false
  return true
}

/** 首个命中即停；都不命中返回 null，由调用方决定是否交给模型兜底。 */
export function evaluateIntent(rs: IntentRuleset, e: Event): RouteDecision | null {
  for (const rule of rs.rules) {
    if (!matches(rule.when, e)) continue
    return {
      intent: rule.then.intent,
      confidence: rule.then.confidence,
      byRule: rule.id,
      ...(rule.then.note === undefined ? {} : { note: rule.then.note }),
    }
  }
  return null
}
