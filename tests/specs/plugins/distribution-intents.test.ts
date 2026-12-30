import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import * as distribution from '../../../src/plugins/scenario-distribution/index.ts'
import type { PluginContextV2 } from '../../../src/domain/plugin-v2.ts'
import type { Event } from '../../../src/domain/types.ts'

function intentsFile(yaml: string): string {
  const file = join(mkdtempSync(join(tmpdir(), 'lingcub-intents-')), 'intents.yaml')
  writeFileSync(file, yaml)
  return file
}

function ev(over: Partial<Event> = {}): Event {
  return {
    id: 'ev-1',
    source: 'source-feishu-im',
    externalId: 'm-1',
    receivedAt: '2026-11-13T09:00:00.000Z',
    occurredAt: '2026-11-13T09:00:00.000Z',
    actor: { id: 'ou_1', name: 'Yue' },
    channel: { kind: 'dm', id: 'oc_dm' },
    text: '帮我开个窗口',
    raw: {},
    ...over,
  }
}

interface Harness {
  run(event: Event): Promise<{
    payload: { decision: { ruleId?: string; targets: string[] }; route?: { intent: string; source: string; error?: string } }
    /** `message.analyzed` 处理器本身的耗时（不含后台判定） */
    handlerMs: number
  }>
  routeCalls: number
}

function harness(opts: {
  intentsYaml: string
  rules?: unknown[]
  fallback?: 'model' | 'none'
  hasRoute?: boolean
  routeResult?: { intent: string; confidence: number; rationale: string }
  /** 让 ai.route 抛错；字符串可自定义错误文案 */
  routeThrows?: boolean | string
  sources?: string[]
  /** 这条消息是否落在已绑定话题里（模拟 state.session.route 有返回） */
  boundThread?: boolean
  /** 判意图的会话类型（默认只判私聊） */
  channelKinds?: ('dm' | 'group')[]
  /** 模拟模型慢调用：ai.route 延迟多久返回 */
  routeDelayMs?: number
}): Harness {
  const handlers = new Map<string, (e: { id: string; payload: unknown }) => Promise<void> | void>()
  const emitted: { payload: unknown }[] = []
  const state = { routeCalls: 0 }
  const ctx = {
    config: distribution.manifest.config.parse({
      rules: opts.rules ?? [{ id: 'dm-card', when: { channelKinds: ['dm'] }, targets: ['feishu-card'] }],
      intents: {
        path: intentsFile(opts.intentsYaml),
        ...(opts.fallback ? { fallback: opts.fallback } : {}),
        ...(opts.sources ? { sources: opts.sources } : {}),
        ...(opts.channelKinds ? { channelKinds: opts.channelKinds } : {}),
      },
    }),
    log: () => {},
    on: (kind: string, handler: (e: { id: string; payload: unknown }) => Promise<void> | void) =>
      handlers.set(kind, handler),
    // 与内核同名语义：长活后台跑，handler 立刻返回
    background: (label: string, fn: () => Promise<void> | void) => {
      void Promise.resolve().then(fn).catch(() => {})
    },
    emit: (kind: string, payload: unknown) => {
      if (kind === 'distribution.decided') emitted.push({ payload })
    },
    has: (name: string) =>
      name === 'ai.route' ? opts.hasRoute !== false : name === 'state.session.route' ? opts.boundThread !== undefined : false,
    call: async (name: string) => {
      if (name === 'state.session.route') return opts.boundThread ? { id: 'sess-bound' } : null
      state.routeCalls++
      if (opts.routeDelayMs) await new Promise((r) => setTimeout(r, opts.routeDelayMs))
      if (opts.routeThrows) throw new Error(typeof opts.routeThrows === 'string' ? opts.routeThrows : '模型挂了')
      return opts.routeResult ?? { intent: 'consult', confidence: 0.9, rationale: '要查资料' }
    },
  } as unknown as PluginContextV2

  distribution.setup(ctx)
  return {
    routeCalls: 0,
    async run(event: Event) {
      const t0 = Date.now()
      await handlers.get('message.analyzed')?.({
        id: `analysis:${event.id}`,
        payload: {
          event,
          analysis: { eventId: event.id, summary: '摘要', status: 'ok', contextCount: 0, origin: 'live' },
        },
      })
      const handlerMs = Date.now() - t0
      // 处理器只负责返回，判定与 emit 在后台跑：等它把结果 emit 出来（最多 2s）。
      const deadline = Date.now() + 2_000
      while (!emitted.length && Date.now() < deadline) await new Promise((r) => setTimeout(r, 5))
      const last = emitted.at(-1) as { payload: unknown } | undefined
      return { payload: last?.payload, handlerMs } as never
    },
    get routeCalls() {
      return state.routeCalls
    },
  } as Harness
}

test('规则命中：意图来自规则表，不调模型', async () => {
  const h = harness({
    intentsYaml: `
rules:
  - id: dm-create-window
    when: { channelKinds: [dm], textMatches: '开个窗口' }
    then: { intent: create-window, confidence: 0.9, note: 建窗指令 }
`,
  })
  const r = await h.run(ev())
  assert.equal(r.payload.route?.intent, 'create-window')
  assert.equal(r.payload.route?.source, 'rule')
  assert.equal(h.routeCalls, 0, '规则命中不该再调模型')
})

test('规则没命中：交给 ai.route，模型的意图写进决策载荷', async () => {
  const h = harness({
    intentsYaml: `
rules:
  - id: never
    when: { textMatches: 'zzz' }
    then: { intent: none, confidence: 1 }
`,
    routeResult: { intent: 'relay', confidence: 0.8, rationale: '要转达给张三' },
  })
  const r = await h.run(ev({ text: '把结论发给张三' }))
  assert.equal(h.routeCalls, 1)
  assert.equal(r.payload.route?.intent, 'relay')
  assert.equal(r.payload.route?.source, 'model')
})

test('模型置信度低于门槛：按 none 处理，不乱派', async () => {
  const h = harness({
    intentsYaml: `
rules:
  - id: never
    when: { textMatches: 'zzz' }
    then: { intent: none, confidence: 1 }
`,
    routeResult: { intent: 'create-window', confidence: 0.2, rationale: '猜的' },
  })
  const r = await h.run(ev({ text: '嗯' }))
  assert.equal(r.payload.route?.intent, 'none')
  assert.equal(r.payload.route?.source, 'model')
})

test('模型挂了（超时/退出码）：降级 none 并记下错误，分发照常进行', async () => {
  const h = harness({
    intentsYaml: `
rules:
  - id: never
    when: { textMatches: 'zzz' }
    then: { intent: none, confidence: 1 }
`,
    routeThrows: '能力超时（180000ms）：ai.route',
  })
  const r = await h.run(ev({ text: '随便说点' }))
  assert.equal(r.payload.route?.intent, 'none')
  assert.match(String(r.payload.route?.error), /超时/)
  assert.deepEqual(r.payload.decision.targets, ['feishu-card'], '意图判不出也要按来源规则分发')
})

test('模型越界答题（输出里没有 JSON）：按 consult 处理，别把问题变成闲聊', async () => {
  const h = harness({
    intentsYaml: `
rules:
  - id: never
    when: { textMatches: 'zzz' }
    then: { intent: none, confidence: 1 }
`,
    routeThrows: '意图模型输出无有效 JSON：我查了工作区配置和 Claude 执行器的实际扫描结果，结果分两层：…',
  })
  const r = await h.run(ev({ text: '帮我看看有哪些工作区可以开 Claude code 窗口' }))
  assert.equal(r.payload.route?.intent, 'consult')
  assert.equal(r.payload.route?.source, 'none')
  assert.match(String(r.payload.route?.error), /无有效 JSON/)
})

test('来源不在意图判定范围：不判意图、不调模型（钉钉保持原样）', async () => {
  const h = harness({
    intentsYaml: `
rules:
  - id: dm-create-window
    when: { channelKinds: [dm], textMatches: '开个窗口' }
    then: { intent: create-window, confidence: 0.9 }
`,
    rules: [{ id: 'dingtalk', when: { sources: ['source-dingtalk'] }, targets: ['feishu-card'] }],
    sources: ['source-feishu-im'],
  })
  const r = await h.run(ev({ source: 'source-dingtalk', channel: { kind: 'dm', id: 'c1' }, text: '帮我开个窗口' }))
  assert.equal(h.routeCalls, 0)
  assert.equal(r.payload.route, undefined, '不判意图就不该在载荷里出现 route')
  assert.deepEqual(r.payload.decision.targets, ['feishu-card'])
})

test('出口规则可以按意图选：create-window 才给 dispatch', async () => {
  const h = harness({
    intentsYaml: `
rules:
  - id: dm-create-window
    when: { textMatches: '开个窗口' }
    then: { intent: create-window, confidence: 0.9 }
`,
    rules: [
      { id: 'win', when: { intents: ['create-window'] }, targets: ['dispatch'] },
      { id: 'any', when: { channelKinds: ['dm'] }, targets: ['feishu-card'] },
    ],
  })
  const r = await h.run(ev())
  assert.equal(r.payload.decision.ruleId, 'win')
  assert.deepEqual(r.payload.decision.targets, ['dispatch'])
})
test('已绑定话题里的消息不判意图：窗口在答，机器人不再另开一条链路', async () => {
  const h = harness({
    boundThread: true,
    intentsYaml: 'rules:\n  - id: never\n    when: { textMatches: "^永不命中$" }\n    then: { intent: consult, confidence: 0.9 }',
  })
  const out = await h.run(ev({ text: '按照目标来看，整体测试进度如何？', threadId: 'omt_1' }))
  assert.equal(h.routeCalls, 0, '绑定了就不该再问模型')
  assert.equal((out as unknown as { payload: { route?: unknown } }).payload.route, undefined, '不该产出 route')
})

test('未绑定话题照常判意图（别把窗口外的消息也静默掉）', async () => {
  const h = harness({
    boundThread: false,
    intentsYaml: 'rules:\n  - id: never\n    when: { textMatches: "^永不命中$" }\n    then: { intent: consult, confidence: 0.9 }',
  })
  const out = await h.run(ev({ text: '帮我查下昨天的事', threadId: 'omt_2' }))
  assert.equal((out as unknown as { payload: { route?: { intent?: string } } }).payload.route?.intent, 'consult')
})
test('群消息规则没命中时不走模型：机器人不在群里插话', async () => {
  const h = harness({
    intentsYaml: 'rules:\n  - id: never\n    when: { textMatches: "^永不命中$" }\n    then: { intent: consult, confidence: 0.9 }',
  })
  const out = await h.run(ev({ text: '都需要', channel: { kind: 'group', id: 'oc_group' } }))
  assert.equal(h.routeCalls, 0, '群消息不该再问模型')
  assert.equal((out as unknown as { payload: { route?: unknown } }).payload.route, undefined)
})

test('群里发新话题：规则直接判 create-window，不问模型', async () => {
  const h = harness({
    intentsYaml: `
rules:
  - id: group-topic-create-window
    when: { channelKinds: [group], threadRoot: true }
    then: { intent: create-window, confidence: 0.85 }
`,
    rules: [{ id: 'win', when: { intents: ['create-window'] }, targets: ['feishu-card'] }],
  })
  const out = await h.run(
    ev({ text: '专利申请', channel: { kind: 'group', id: 'oc_group' }, threadId: 'omt_1' }),
  )
  assert.equal(h.routeCalls, 0, '规则命中不该再问模型')
  assert.equal(out.payload.route?.intent, 'create-window')
  assert.equal(out.payload.route?.source, 'rule')
  assert.deepEqual(out.payload.decision.targets, ['feishu-card'])
})

test('群话题内回复不判意图：窗口在答，机器人不另开一条链路', async () => {
  const h = harness({
    intentsYaml: `
rules:
  - id: group-topic-create-window
    when: { channelKinds: [group], threadRoot: true }
    then: { intent: create-window, confidence: 0.85 }
`,
  })
  const out = await h.run(
    ev({
      text: '按照目标来看，整体测试进度如何',
      channel: { kind: 'group', id: 'oc_group' },
      threadId: 'omt_1',
      rootId: 'om_root',
    }),
  )
  assert.equal(h.routeCalls, 0, '群里的回复不交给模型')
  assert.equal((out as unknown as { payload: { route?: unknown } }).payload.route, undefined)
})

test('群里整条只有一句「#新窗」：显式命令入口照样判 create-window', async () => {
  const h = harness({
    intentsYaml: `
rules:
  - id: group-create-window
    when: { channelKinds: [group], textMatches: '^#?(新窗|新建窗口)$' }
    then: { intent: create-window, confidence: 0.9 }
`,
  })
  const out = await h.run(ev({ text: '#新窗', channel: { kind: 'group', id: 'oc_group' } }))
  assert.equal(out.payload.route?.intent, 'create-window')
  assert.equal(h.routeCalls, 0)
})

test('模型慢时处理器立即返回，判定在后台跑完（别撞 5s 投递超时）', async () => {
  const h = harness({
    intentsYaml: `
rules:
  - id: never
    when: { textMatches: 'zzz' }
    then: { intent: none, confidence: 1 }
`,
    routeDelayMs: 400,
    routeResult: { intent: 'consult', confidence: 0.8, rationale: '要查资料' },
  })
  const r = await h.run(ev({ text: '帮我看看有哪些工作区' }))
  assert.ok(r.handlerMs < 100, `处理器应立刻返回，实测 ${r.handlerMs}ms`)
  assert.equal(h.routeCalls, 1, '只调一次模型，不该被投递层重试')
  assert.equal(r.payload.route?.intent, 'consult', '后台判定仍要落进决策载荷')
})

test('打开 group 判定后才对群消息走模型兜底（显式配置才生效）', async () => {
  const h = harness({
    intentsYaml: 'rules:\n  - id: never\n    when: { textMatches: "^永不命中$" }\n    then: { intent: consult, confidence: 0.9 }',
    channelKinds: ['dm', 'group'],
  })
  const out = await h.run(ev({ text: '都需要', channel: { kind: 'group', id: 'oc_group' } }))
  assert.equal((out as unknown as { payload: { route?: { intent?: string } } }).payload.route?.intent, 'consult')
})
