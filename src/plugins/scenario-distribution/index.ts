/**
 * 平台分发决策层：只按配置决定“这条已分析消息去哪些出口”。
 *
 * 规则是确定性的代码查表；模型给的 analysis 只是输入之一，不直接决定出口。
 * 出口消费者（飞书卡、任务、执行器、文档）只订阅 distribution.decided。
 */

import { z } from 'zod'
import { DISTRIBUTION_DECIDED } from '../../domain/events.ts'
import type { ManifestV2, PluginContextV2 } from '../../domain/plugin-v2.ts'
import type { Event, MessageAnalysis } from '../../domain/types.ts'
import { ROUTE_INTENTS, evaluateIntent, loadIntentRules, type IntentRuleset, type RouteIntent } from '../../plugin-kit/intents.ts'

const Rule = z
  .object({
    id: z.string().min(1),
    when: z
      .object({
        sources: z.array(z.string()).optional(),
        channelKinds: z.array(z.enum(['dm', 'group'])).optional(),
        urgency: z.array(z.enum(['low', 'normal', 'high'])).optional(),
        /** 按意图选出口：意图由规则表或一次模型判定得出（见下方 intents 配置）。 */
        intents: z.array(z.enum(ROUTE_INTENTS)).optional(),
      })
      .strict()
      .default({}),
    targets: z.array(z.string().min(1)).min(1),
  })
  .strict()

export type DistributionRule = z.infer<typeof Rule>

/** 意图判定的结果：来源 rule=规则表命中，model=模型兜底，none=不判或判不出。 */
export interface RouteInfo {
  intent: RouteIntent
  confidence: number
  source: 'rule' | 'model' | 'none'
  byRule?: string
  note?: string
  error?: string
}

export function decideDistribution(
  rules: DistributionRule[],
  input: {
    source: string
    channelKind: 'dm' | 'group'
    urgency?: MessageAnalysis['urgency']
    intent?: RouteIntent
  },
): { ruleId?: string; targets: string[] } {
  for (const rule of rules) {
    const w = rule.when
    if (w.sources && !w.sources.includes(input.source)) continue
    if (w.channelKinds && !w.channelKinds.includes(input.channelKind)) continue
    if (w.urgency && (!input.urgency || !w.urgency.includes(input.urgency))) continue
    if (w.intents && (!input.intent || !w.intents.includes(input.intent))) continue
    return { ruleId: rule.id, targets: rule.targets }
  }
  return { targets: [] }
}

export const manifest: ManifestV2 = {
  v: 2,
  id: 'scenario-distribution',
  roles: ['scenario'],
  on: ['message.analyzed'],
  wants: ['ai.route'],
  config: z
    .object({
      rules: z.array(Rule).default([]),
      /**
       * 意图判定：规则表优先，没命中再交给模型一次。
       * `sources` 留空 = 所有来源都判；默认只对飞书来源判——钉钉那边是「数据源 → 转发群 + 总结」，
       * 不该为每条消息再付一次模型调用。
       */
      intents: z
        .object({
          enabled: z.boolean().default(true),
          path: z.string().default('config/intents.yaml'),
          sources: z.array(z.string()).default(['source-feishu-im']),
          /**
           * 规则没命中时，允许交给模型兜底的会话类型（默认只给私聊）。
           *
           * 规则表本身对两种会话都生效（规则自己用 `channelKinds` 限定适用面）；
           * 这里只挡模型：群里的闲聊若也交给模型，就会被判成 consult 逐条插话
           * （2026-11-14 实测一个群 10 条回复，含「前面还有 N 条在查」和模型超时回执）。
           * 群是干活的入口（新话题 / #新窗），不是聊天对象。
           */
          channelKinds: z.array(z.enum(['dm', 'group'])).default(['dm']),
          /** 规则没命中时：model=调一次 ai.route；none=直接判 none（不花钱） */
          fallback: z.enum(['model', 'none']).default('model'),
          /** 模型给的置信度低于它就算判不出，走 none。 */
          minConfidence: z.number().min(0).max(1).default(0.55),
          /**
           * 已绑定话题里的消息不判意图（默认开）。
           * 那些消息归窗口（session-post 直投）；再判一次会变成「窗口在答、机器人另开链路也答」。
           */
          skipBoundThreads: z.boolean().default(true),
        })
        .strict()
        .default({}),
    })
    .strict(),
}

export function setup(ctx: PluginContextV2): void {
  const cfg = ctx.config as {
    rules: DistributionRule[]
    intents: {
      enabled: boolean
      path: string
      sources: string[]
      channelKinds: ('dm' | 'group')[]
      fallback: 'model' | 'none'
      minConfidence: number
      skipBoundThreads: boolean
    }
  }

  // 配置错了就在启动期炸掉，不带病运行（规则表是路由的唯一事实来源）。
  const intentset: IntentRuleset | null = cfg.intents.enabled ? loadIntentRules(cfg.intents.path) : null
  if (intentset) {
    ctx.log('info', `意图规则表已加载：${intentset.rules.length} 条（${cfg.intents.path}），来源过滤=${cfg.intents.sources.join(',') || '全部'}`)
  }

  /**
   * 这条消息是不是落在「已绑定窗口的话题」里。
   * 判断不出来就当没绑定（宁可多判一次，也不要让窗口里的消息彻底没人管）。
   */
  const isBoundThread = async (event: Event): Promise<boolean> => {
    if (!ctx.has('state.session.route')) return false
    try {
      const s = await ctx.call<{ id?: string } | null>('state.session.route', {
        chatId: event.channel.id,
        threadId: event.threadId,
        rootId: event.rootId,
      })
      return Boolean(s?.id)
    } catch (err) {
      ctx.log('warn', `判断话题是否已绑定失败（按未绑定处理）：${err instanceof Error ? err.message : String(err)}`)
      return false
    }
  }

  const routeOf = async (event: Event): Promise<RouteInfo | undefined> => {
    if (!cfg.intents.enabled) return undefined
    if (cfg.intents.sources.length && !cfg.intents.sources.includes(event.source)) return undefined

    // 规则表对私聊和群都生效：规则自己用 channelKinds / threadRoot 限定适用面。
    // 群里只留「新话题」「#新窗」这类明确入口，闲聊不在这里出结果。
    const byRule = intentset ? evaluateIntent(intentset, event) : null
    if (byRule) {
      return {
        intent: byRule.intent,
        confidence: byRule.confidence,
        source: 'rule',
        byRule: byRule.byRule,
        ...(byRule.note === undefined ? {} : { note: byRule.note }),
      }
    }

    // 模型兜底只给配置里的会话类型：默认私聊。群里闲聊交给模型就会逐条插话。
    const kind = event.channel.kind === 'group' ? 'group' : 'dm'
    if (!cfg.intents.channelKinds.includes(kind)) return undefined
    if (cfg.intents.fallback === 'none' || !ctx.has('ai.route')) {
      return { intent: 'none', confidence: 0, source: 'none' }
    }
    try {
      const r = await ctx.call<{ intent: RouteIntent; confidence: number; rationale: string }>('ai.route', {
        event: {
          id: event.id,
          source: event.source,
          externalId: event.externalId,
          occurredAt: event.occurredAt,
          actor: event.actor,
          channel: event.channel,
          text: event.text,
        },
      })
      if (!r || r.confidence < cfg.intents.minConfidence) {
        return { intent: 'none', confidence: r?.confidence ?? 0, source: 'model', note: r?.rationale }
      }
      return { intent: r.intent, confidence: r.confidence, source: 'model', note: r.rationale }
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err)
      // 「模型越界答题」（输出里没有 JSON，而是把答案写出来了）与「模型挂了/超时」要分开：
      // 前者说明它认为这是信息查询，判 consult 至少能给用户一个答复；后者才该判 none。
      // 2026-11-18 实测：近 7 天 ai.route 失败 18/74 次，其中两次就是模型直接列了配置表/做了总结。
      const answered = /无有效 JSON/.test(error)
      const intent: RouteIntent = answered ? 'consult' : 'none'
      ctx.log('warn', `意图模型失败，按 ${intent} 处理 ${event.id}：${error}`)
      return { intent, confidence: 0, source: 'none', error }
    }
  }

  const handleAnalyzed = async (e: { id: string; payload: unknown }): Promise<void> => {
    const payload = e.payload as { event: Event; analysis: MessageAnalysis }
    const event = payload.event
    const analysis = payload.analysis
    // 受控补分析（backfill）不落副作用，也不判意图：避免旧消息重新触发路由。
    // 已绑定话题里的消息也不判：那些消息归窗口（session-post 直投），再判一次就会出现
    // 「窗口在答、机器人另开一条链路也答」的双回复（2026-11-14 实测到 2 例）。
    const bound = cfg.intents.skipBoundThreads ? await isBoundThread(event) : false
    const route = analysis.origin === 'backfill' || bound ? undefined : await routeOf(event)
    const decision =
      analysis.origin === 'backfill'
        ? { targets: [] }
        : decideDistribution(cfg.rules, {
            source: event.source,
            channelKind: event.channel.kind === 'group' ? 'group' : 'dm',
            urgency: analysis.urgency,
            ...(route === undefined ? {} : { intent: route.intent }),
          })
    ctx.emit(
      DISTRIBUTION_DECIDED,
      { event, analysis, decision, ...(route === undefined ? {} : { route }) },
      {
        id: `distribution:${event.id}:${analysis.attempt ?? 1}:${decision.ruleId ?? 'none'}:${route?.intent ?? '-'}`,
        subject: event.channel.id,
        causedBy: e.id,
      },
    )
    ctx.log(
      'info',
      `分发 ${event.id} intent=${route?.intent ?? (bound ? 'bound-thread' : '-')}${route ? `/${route.source}` : ''} rule=${
        decision.ruleId ?? (analysis.origin === 'backfill' ? 'backfill-suppressed' : 'none')
      } targets=${decision.targets.join(',') || 'none'}`,
    )
  }

  // 判定要等一次模型（claude 单次 15–60s），必须走后台：handler 同步 await 会撞 5s 投递超时，
  // 重投后每条消息烧多次 ai.route（2026-11-18 实测 3 次、124 秒）。
  ctx.on('message.analyzed', (e) => {
    ctx.background(`分发 ${e.id}`, () => handleAnalyzed(e))
  })
}
