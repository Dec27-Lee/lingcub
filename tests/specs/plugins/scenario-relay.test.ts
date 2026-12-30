import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { z } from 'zod'
import * as relay from '../../../src/plugins/scenario-relay/index.ts'
import * as dingtalkPlugin from '../../../src/plugins/channel-dingtalk/index.ts'
import type { Channel } from '../../../src/domain/ports.ts'
import type { PluginContextV2 } from '../../../src/domain/plugin-v2.ts'
import type { Event } from '../../../src/domain/types.ts'
import { Capabilities } from '../../../src/kernel/capabilities.ts'
import { ConfigSchema, type Config } from '../../../src/kernel/config.ts'
import { createEffectRouter } from '../../../src/kernel/effect-router.ts'
import { EventLog } from '../../../src/kernel/event-log.ts'
import { registerKernelCapabilities } from '../../../src/kernel/kernel-capabilities.ts'
import { Outbox } from '../../../src/kernel/outbox.ts'
import { createDeliver } from '../../../src/kernel/pipeline.ts'
import { assembleV2 } from '../../../src/kernel/plugin-v2/index.ts'
import { createGate } from '../../../src/kernel/policy.ts'
import { createReceiptSettler } from '../../../src/kernel/receipts.ts'
import { openStore, type Store } from '../../../src/kernel/store.ts'
import type { Ports } from '../../../src/kernel/wiring.ts'
import type { Ruleset } from '../../../src/routing/rules.ts'

const silent = (): void => {}
const rules: Ruleset = { rules: [], allowlist: { groups: [], people: [], keywords: [] } }
const t = '2026-11-13T05:00:00.000Z'
const APPLE = 'DdMerchantZhang0000000001'
const APPLE2 = 'DdMerchantZhang0000000002'

/** 钉钉找人工具的 stdout 形状（实测 `dws contact +search-user --query … -f json`）。 */
function dingtalkHit(users: { name: string; openDingTalkId: string; title?: string }[]): string {
  return JSON.stringify({ count: users.length, users })
}

const ONE = dingtalkHit([{ name: '张三', openDingTalkId: APPLE, title: '研发组副主管' }])
const TWO = dingtalkHit([
  { name: '张三', openDingTalkId: APPLE, title: '研发组副主管' },
  { name: '张三', openDingTalkId: APPLE2, title: '产品经理' },
])
const NONE = dingtalkHit([])

interface Call {
  openId: string
  text: string
  key: string
}

interface Harness {
  store: Store
  /** 飞书来源的回话（notify.reply） */
  replies: { chatId: string; text: string; messageId?: string }[]
  /** 飞书收件人（notify.dm.send） */
  cards: { userId: string; card: unknown; key: string }[]
  /** 钉钉出站（transport.dingtalk.direct，按 openDingtalkId 直发）的全部调用 */
  dingtalk: () => Call[]
  /** 回给发起人的话：飞书走 replies，钉钉走 relay-reply:* 的直发记录 */
  says: () => string[]
  /** 真正发给收件人的调用：relay-send:* */
  sent: () => Call[]
  queries: { tool: string; params: Record<string, string> }[]
  aiTasks: string[]
  setAi: (text: string, throws?: boolean) => void
  setQuery: (reply: { code: number; stdout: string; stderr: string; error?: string }) => void
  runDecided: (event: Event, intent?: string) => Promise<void>
  runMessage: (event: Event) => Promise<void>
  /** 再跑一轮总线（收据回填 → effect.failed 之类要靠它落地） */
  flush: () => Promise<void>
  /** 草稿事件，最新的一条在前（store.queryEventLog 是 seq 倒序） */
  draftEvents: () => { status: string; chatId: string; recipient?: { id: string } }[]
  close: () => Promise<void>
}

interface SetupOpts {
  withAi?: boolean
  withQuery?: boolean
  maxAttempts?: number
  /** 草稿有效期（分钟），默认用场景自己的 30 分钟 */
  ttlMinutes?: number
  /** 只让真正发出去的那条失败（回话照常成功），用来验证「失败要回原因」 */
  failOnSend?: boolean
}

async function setup(opts: SetupOpts = {}): Promise<Harness> {
  const dir = mkdtempSync(join(process.cwd(), 'data', 'tmp-relay-'))
  const record = join(dir, 'sent.ndjson')
  const script = join(dir, 'direct.mjs')
  writeFileSync(
    script,
    `import { appendFileSync } from 'node:fs'
const [record, openId, text, key] = process.argv.slice(2)
${opts.failOnSend ? `if (String(key).startsWith('relay-send:')) { console.error('missing_scope: chat:message:send'); process.exit(1) }` : ''}
appendFileSync(record, JSON.stringify([openId, text, key]) + '\\n')
console.log(JSON.stringify({ ok: true, messageId: 'om_direct' }))
`,
    'utf8',
  )

  const store = openStore(':memory:')
  const eventLog = new EventLog(store, { log: silent })
  const replies: Harness['replies'] = []
  const cards: Harness['cards'] = []
  const queries: Harness['queries'] = []
  const aiTasks: string[] = []
  const state = { aiReply: '', aiThrows: false, query: { code: 0, stdout: ONE, stderr: '' } }

  const feishu = {
    async send(a: { chatId: string; text: string; replyTo?: string }) {
      replies.push({ chatId: a.chatId, text: a.text, ...(a.replyTo ? { messageId: a.replyTo } : {}) })
      return { status: 'sent' as const, messageId: `om_${replies.length}` }
    },
    async sendDm(a: { userId: string; card: unknown }, key: string) {
      cards.push({ userId: a.userId, card: a.card, key })
      return { status: 'sent' as const, messageId: `om_dm_${cards.length}` }
    },
  } as unknown as Channel

  const ports = {
    sources: new Map(),
    channels: new Map<string, Channel>([['channel-feishu', feishu]]),
    classifiers: new Map(),
    executors: new Map(),
  } as unknown as Ports

  const config: Config = ConfigSchema.parse({
    store: { path: ':memory:' },
    mode: 'auto',
    channels: { feishu: { plugin: 'channel-feishu', defaultChatId: 'oc_dm' } },
    plugins: {
      dingtalk: {
        plugin: 'channel-dingtalk',
        enabled: true,
        enabledO2o: false,
        enabledGroup: false,
        binary: process.execPath,
        directArgs: [script, record, '{{openId}}', '{{text}}', '{{key}}'],
      },
      ...(opts.withQuery === false ? {} : { query: { plugin: 'capability-query', enabled: true } }),
      ...(opts.withAi === false ? {} : { ai: { plugin: 'capability-ai', enabled: true } }),
    },
    scenarios: {
      relay: {
        plugin: 'scenario-relay',
        enabled: true,
        ...(opts.ttlMinutes ? { ttlMinutes: opts.ttlMinutes } : {}),
      },
    },
  })

  const outbox = new Outbox(store, createDeliver({ ports, config, projects: { workspaces: [] }, store, log: silent }), {
    log: silent,
    maxAttempts: opts.maxAttempts ?? 3,
    onSettled: createReceiptSettler(store, eventLog, silent),
  })
  const capabilities = new Capabilities(store, {
    log: silent,
    gate: createGate({ config, store, log: silent }),
    enqueue: createEffectRouter({ store, outbox, config, projects: { workspaces: [] } }),
  })
  registerKernelCapabilities({ capabilities, config, projects: { workspaces: [] }, rules, ports, store, log: silent })

  // 假能力桩：ai.ask / query.run 由同事的插件提供，这里只保留可观测的最小行为
  const fakeAi = {
    manifest: {
      v: 2 as const,
      id: 'capability-ai',
      roles: ['capability'] as const,
      provides: [{ name: 'ai.ask', effect: 'none' as const }],
      config: z.object({}).strict(),
    },
    setup(ctx: PluginContextV2) {
      ctx.provide(
        'ai.ask',
        { input: z.object({ task: z.string() }), output: z.object({ text: z.string() }) },
        (input) => {
          aiTasks.push(input.task)
          if (state.aiThrows) throw new Error('模型挂了')
          return { text: state.aiReply }
        },
      )
    },
  }
  const fakeQuery = {
    manifest: {
      v: 2 as const,
      id: 'capability-query',
      roles: ['capability'] as const,
      provides: [{ name: 'query.run', effect: 'none' as const }],
      config: z.object({}).strict(),
    },
    setup(ctx: PluginContextV2) {
      ctx.provide(
        'query.run',
        {
          input: z.object({ tool: z.string(), params: z.record(z.string()).default({}) }),
          output: z.object({
            code: z.number(),
            stdout: z.string(),
            stderr: z.string(),
            error: z.string().optional(),
          }),
        },
        (input) => {
          queries.push({ tool: input.tool, params: input.params })
          return state.query
        },
      )
    },
  }

  const modules = [
    { manifest: relay.manifest, module: relay },
    { manifest: dingtalkPlugin.manifest, module: dingtalkPlugin },
    ...(opts.withAi === false ? [] : [{ manifest: fakeAi.manifest as never, module: fakeAi }]),
    ...(opts.withQuery === false ? [] : [{ manifest: fakeQuery.manifest as never, module: fakeQuery }]),
  ]
  const asm = await assembleV2(modules, {
    config,
    log: silent,
    eventLog,
    capabilities,
    onPort: (id, p) => {
      if (id === 'channel-dingtalk') ports.channels.set('channel-dingtalk', p as Channel)
    },
  })

  // 钉钉直发脚本把 argv 落文件：幂等键是否真的进了命令行以文件为准
  const dingtalk = (): Call[] => {
    try {
      return readFileSync(record, 'utf8')
        .split('\n')
        .filter((l) => l.trim())
        .map((l) => {
          const argv = JSON.parse(l) as string[]
          return { openId: argv[0] ?? '', text: argv[1] ?? '', key: argv[2] ?? '' }
        })
    } catch {
      return []
    }
  }

  const drain = async (): Promise<void> => {
    await eventLog.tick()
    await relay.idle()
    await outbox.tick()
  }

  return {
    store,
    replies,
    cards,
    dingtalk,
    says: () => {
      const viaFeishu = replies.map((r) => r.text)
      if (viaFeishu.length) return viaFeishu
      return dingtalk()
        .filter((c) => c.key.startsWith('relay-reply:'))
        .map((c) => c.text)
    },
    sent: () => dingtalk().filter((c) => c.key.startsWith('relay-send:')),
    queries,
    aiTasks,
    setAi: (text, throws = false) => {
      state.aiReply = text
      state.aiThrows = throws
    },
    setQuery: (reply) => {
      state.query = reply
    },
    async runDecided(event, intent = 'relay') {
      eventLog.append({
        id: `distribution:${event.id}`,
        kind: 'distribution.decided',
        source: 'scenario-distribution',
        subject: event.channel.id,
        payload: {
          event,
          analysis: { eventId: event.id, summary: '要转达', status: 'ok', contextCount: 0, origin: 'live' },
          decision: { ruleId: 'relay', targets: [] },
          route: { intent, confidence: 0.9, source: 'model' },
        },
      })
      await drain()
    },
    async runMessage(event) {
      eventLog.append({ id: event.id, kind: 'message.received', source: event.source, payload: event })
      await drain()
    },
    flush: drain,
    draftEvents() {
      return store
        .queryEventLog('2020-01-01T00:00:00.000Z', '2100-01-01T00:00:00.000Z', 500)
        .filter((r) => r.kind === 'relay.draft')
        .map((r) => r.payload as { status: string; chatId: string; recipient?: { id: string } })
    },
    async close() {
      await asm.stop()
      store.close()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

/** 假模型的输出：同事的 ai.ask 只回一个文本，场景自己抽 JSON。 */
const parsedTask = (channel: string, name: string, body: string): string =>
  '```json\n' + JSON.stringify({ channel, name, body }) + '\n```'

function dm(over: Partial<Event> = {}): Event {
  return {
    id: 'dt-1',
    source: 'source-dingtalk',
    externalId: 'msg-1',
    receivedAt: t,
    occurredAt: t,
    actor: { id: 'DdR25nblVrmD6TZG3ko9k6TDSu5r6gEq3', name: 'Yue' },
    channel: { kind: 'dm', id: 'cid-1' },
    text: '发给张三：明天十点开会',
    raw: {},
    ...over,
  }
}

/** 同一个人在同一 p2p 会话里的后续回话。 */
function reply(over: Partial<Event> = {}): Event {
  return dm({ id: 'dt-2', externalId: 'msg-2', text: '发', ...over })
}

test('只在路由判出 relay 时动手：别的意图不调模型、不回话、不落草稿', async () => {
  const h = await setup()
  try {
    h.setAi(parsedTask('dingtalk', '张三', '明天十点开会'))
    await h.runDecided(dm(), 'consult')
    assert.deepEqual(h.aiTasks, [], '不是 relay 不该调模型')
    assert.deepEqual(h.says(), [])
    assert.deepEqual(h.draftEvents(), [])
  } finally {
    await h.close()
  }
})

test('没说钉钉还是飞书：按默认渠道出草稿，不逼人重说一遍', async () => {
  const h = await setup()
  try {
    // 模型只给出收件人与正文，没给渠道
    h.setAi(JSON.stringify({ name: '张三', body: '明天十点开会' }))
    await h.runDecided(dm())
    const said = h.says().at(-1) ?? ''
    assert.match(said, /【草稿·未发送】钉钉 → 张三/, `应该按默认渠道（钉钉）出草稿，实际：${said}`)
    assert.deepEqual(h.sent(), [], '出草稿阶段不许真发')
  } finally {
    await h.close()
  }
})

test('解析失败就追问一句：不查人、不出草稿、不发送', async () => {
  const h = await setup()
  try {
    h.setAi('我看不懂这句话')
    await h.runDecided(dm())
    const said = h.says()
    assert.equal(said.length, 1)
    assert.match(said[0] ?? '', /没看懂这条要转给谁/)
    assert.match(said[0] ?? '', /发给 张三：正文/)
    assert.deepEqual(h.queries, [], '解析不出就不许去查人')
    assert.deepEqual(h.sent(), [])
    assert.deepEqual(h.draftEvents(), [])
  } finally {
    await h.close()
  }
})

test('重名：回一条带序号的选择，候选进待选表', async () => {
  const h = await setup()
  try {
    h.setAi(parsedTask('dingtalk', '张三', '明天十点开会'))
    h.setQuery({ code: 0, stdout: TWO, stderr: '' })
    await h.runDecided(dm())
    assert.equal(h.queries.length, 1)
    assert.equal(h.queries[0]?.tool, 'dingtalk.contact.search')
    assert.equal(h.queries[0]?.params['query'], '张三')
    const said = h.says()
    assert.equal(said.length, 1)
    assert.match(said[0] ?? '', /找到 2 个「张三」/)
    assert.match(said[0] ?? '', /1\. 张三 · 研发组副主管/)
    assert.match(said[0] ?? '', /2\. 张三 · 产品经理/)
    assert.equal(h.draftEvents()[0]?.status, 'choosing')
  } finally {
    await h.close()
  }
})

test('选人后出草稿：正文 + 四条命令，没回「发」不发送', async () => {
  const h = await setup()
  try {
    h.setAi(parsedTask('dingtalk', '张三', '明天十点开会'))
    h.setQuery({ code: 0, stdout: TWO, stderr: '' })
    await h.runDecided(dm())
    await h.runMessage(reply({ text: '1' }))
    const text = h.says().at(-1) ?? ''
    assert.match(text, /【草稿·未发送】钉钉 → 张三（研发组副主管）/)
    assert.match(text, /明天十点开会/)
    assert.match(text, /发：现在就发/)
    assert.match(text, /改:<正文>：换掉上面的正文/)
    assert.match(text, /换人:<姓名>：换收件人/)
    assert.match(text, /取消：丢掉这条草稿/)
    assert.deepEqual(h.sent(), [], '没回「发」不许发送')
    assert.equal(h.draftEvents()[0]?.status, 'drafting')
    assert.equal(h.draftEvents()[0]?.recipient?.id, APPLE)
  } finally {
    await h.close()
  }
})

test('改：覆盖正文并重新贴草稿，原正文被替换', async () => {
  const h = await setup()
  try {
    h.setAi(parsedTask('dingtalk', '张三', '明天十点开会'))
    await h.runDecided(dm())
    await h.runMessage(reply({ text: '改:明天十一点开会，带上周报' }))
    const text = h.says().at(-1) ?? ''
    assert.match(text, /明天十一点开会，带上周报/)
    assert.doesNotMatch(text, /明天十点开会/)
    assert.deepEqual(h.sent(), [], '改正文不是发送指令')
  } finally {
    await h.close()
  }
})

test('换人：重新查人，命中唯一就换收件人（正文不动）', async () => {
  const h = await setup()
  try {
    h.setAi(parsedTask('dingtalk', '张三', '明天十点开会'))
    await h.runDecided(dm())
    h.setQuery({
      code: 0,
      stdout: dingtalkHit([{ name: '李四', openDingTalkId: 'DdMerchantLi0000000000001', title: '测试' }]),
      stderr: '',
    })
    await h.runMessage(reply({ text: '换人:李四' }))
    assert.equal(h.queries.at(-1)?.params['query'], '李四')
    const text = h.says().at(-1) ?? ''
    assert.match(text, /钉钉 → 李四（测试）/)
    assert.match(text, /明天十点开会/)
    assert.equal(h.draftEvents()[0]?.recipient?.id, 'DdMerchantLi0000000000001')
  } finally {
    await h.close()
  }
})

test('取消：丢掉草稿，之后再说「发」也不会发送', async () => {
  const h = await setup()
  try {
    h.setAi(parsedTask('dingtalk', '张三', '明天十点开会'))
    await h.runDecided(dm())
    await h.runMessage(reply({ text: '取消' }))
    assert.match(h.says().at(-1) ?? '', /没有发出去/)
    await h.runMessage(reply({ id: 'dt-3', text: '发' }))
    assert.deepEqual(h.sent(), [], '取消之后不许再发')
    assert.equal(h.draftEvents()[0]?.status, 'cancelled')
  } finally {
    await h.close()
  }
})

test('草稿过期：超过有效期再回「发」不发送，只回一句过期', async () => {
  const h = await setup({ ttlMinutes: 0.001 }) // 60ms
  try {
    h.setAi(parsedTask('dingtalk', '张三', '明天十点开会'))
    await h.runDecided(dm())
    assert.equal(h.draftEvents()[0]?.status, 'drafting')
    await new Promise((r) => setTimeout(r, 150))
    await h.runMessage(reply({ text: '发' }))
    assert.deepEqual(h.sent(), [], '过期的草稿不许发送')
    assert.match(h.says().at(-1) ?? '', /已经过期/)
    assert.equal(h.draftEvents()[0]?.status, 'cancelled')
  } finally {
    await h.close()
  }
})

test('「发」只发送一次：重复点不重发，幂等键就是草稿 id', async () => {
  const h = await setup()
  try {
    h.setAi(parsedTask('dingtalk', '张三', '明天十点开会'))
    await h.runDecided(dm())
    await h.runMessage(reply({ text: '发' }))
    const first = h.sent()
    assert.equal(first.length, 1, '第一次「发」要真的发出去')
    assert.equal(first[0]?.openId, APPLE)
    assert.equal(first[0]?.text, '明天十点开会')
    assert.equal(first[0]?.key, 'relay-send:draft-dt-1', '幂等键用草稿 id')
    assert.match(h.says().at(-1) ?? '', /已发给 张三/)

    await h.runMessage(reply({ id: 'dt-3', text: '发' }))
    assert.equal(h.sent().length, 1, '同一草稿重复「发」不能再发一次')
    assert.match(h.says().at(-1) ?? '', /不重复发送/)
    assert.notEqual(h.store.findCapabilityCallByOpKey('relay-send:draft-dt-1'), null, '同一 opKey 只留一条收据')
  } finally {
    await h.close()
  }
})

test('缺能力就说清原因：没查询能力回「这个渠道暂时查不了人」，没解析能力回失败原因', async () => {
  const noQuery = await setup({ withQuery: false })
  try {
    noQuery.setAi(parsedTask('dingtalk', '张三', '明天十点开会'))
    await noQuery.runDecided(dm())
    assert.match(noQuery.says().at(-1) ?? '', /这个渠道暂时查不了人/)
    assert.deepEqual(noQuery.draftEvents(), [])
  } finally {
    await noQuery.close()
  }

  const noAi = await setup({ withAi: false })
  try {
    await noAi.runDecided(dm())
    assert.match(noAi.says().at(-1) ?? '', /解析能力不在线/)
    assert.deepEqual(noAi.draftEvents(), [])
  } finally {
    await noAi.close()
  }
})

test('名单里没有这个人：回「没找到」，不出草稿', async () => {
  const h = await setup()
  try {
    h.setAi(parsedTask('dingtalk', '张三', '明天十点开会'))
    h.setQuery({ code: 0, stdout: NONE, stderr: '' })
    await h.runDecided(dm())
    assert.match(h.says().at(-1) ?? '', /没找到「张三」/)
    assert.deepEqual(h.draftEvents(), [])
  } finally {
    await h.close()
  }
})

test('飞书收件人走私聊发卡；飞书来源的回话走 notify.reply', async () => {
  const crispr = await setup()
  try {
    crispr.setAi(parsedTask('feishu', '王五', '方案已确认'))
    crispr.setQuery({
      code: 0,
      stdout: JSON.stringify({ ok: true, data: { users: [{ open_id: 'ou_wangwu0000000001', name: '王五' }] } }),
      stderr: '',
    })
    await crispr.runDecided(dm())
    assert.equal(crispr.queries.at(-1)?.tool, 'feishu.contact.search')
    await crispr.runMessage(reply({ text: '发' }))
    assert.equal(crispr.cards.length, 1, '飞书收件人走 notify.dm.send 发卡')
    assert.equal(crispr.cards[0]?.userId, 'ou_wangwu0000000001')
    assert.match(JSON.stringify(crispr.cards[0]?.card), /方案已确认/)
    assert.equal(crispr.cards[0]?.key, 'relay-send:draft-dt-1')
    assert.deepEqual(crispr.sent(), [], '飞书收件人不该走钉钉直发')
  } finally {
    await crispr.close()
  }

  // 发起人在飞书上：回话走 notify.reply，且回到那个 p2p 会话
  const viaFeishu = await setup()
  try {
    viaFeishu.setAi(parsedTask('dingtalk', '张三', '明天十点开会'))
    await viaFeishu.runDecided(
      dm({ source: 'source-feishu-im', channel: { kind: 'dm', id: 'oc_dm' }, actor: { id: 'ou_yue', name: 'Yue' } }),
    )
    assert.equal(viaFeishu.replies.length, 1)
    assert.equal(viaFeishu.replies[0]?.chatId, 'oc_dm')
    assert.match(viaFeishu.replies[0]?.text ?? '', /【草稿·未发送】钉钉 → 张三/)
  } finally {
    await viaFeishu.close()
  }
})

test('发送失败回明确原因：死信后回一句，不自动重发', async () => {
  const h = await setup({ failOnSend: true, maxAttempts: 1 })
  try {
    h.setAi(parsedTask('dingtalk', '张三', '明天十点开会'))
    await h.runDecided(dm())
    await h.runMessage(reply({ text: '发' }))
    assert.match(h.says().at(-1) ?? '', /已发给 张三/)
    assert.equal(
      h.store
        .queryEventLog('2020-01-01T00:00:00.000Z', '2100-01-01T00:00:00.000Z', 500)
        .some((r) => r.kind === 'effect.failed'),
      true,
      '发送失败要落 effect.failed',
    )
    await h.flush()
    assert.match(h.says().at(-1) ?? '', /发送失败/)
    assert.match(h.says().at(-1) ?? '', /missing_scope/)
    // 失败也不许自动重发：同一草稿只有一条收据（opKey 唯一），且它是 failed
    assert.equal(h.store.findCapabilityCallByOpKey('relay-send:draft-dt-1')?.status, 'failed')
    await h.flush()
    assert.equal(h.store.findCapabilityCallByOpKey('relay-send:draft-dt-2'), null, '没有第二次发送收据')
  } finally {
    await h.close()
  }
})

test('钉钉直发模板：默认命令带 --open-dingtalk-id 与 --idempotency-key，既有回执模板不动', () => {
  const cfg = dingtalkPlugin.manifest.config.parse({})
  const direct = cfg.directArgs as string[]
  assert.deepEqual(direct.slice(0, 5), ['chat', '+messages-send', '--as', 'user', '--open-dingtalk-id'])
  assert.equal(direct.includes('{{openId}}'), true)
  assert.equal(direct.includes('--idempotency-key'), true)
  assert.equal(direct.includes('{{key}}'), true)
  const replyArgs = cfg.replyArgs as string[]
  assert.deepEqual(replyArgs.slice(0, 5), ['chat', '+messages-reply', '--as', 'user', '--open-dingtalk-id'])
  assert.deepEqual((dingtalkPlugin.manifest.provides ?? []).map((p) => p.name), [
    'transport.dingtalk.send',
    'transport.dingtalk.direct',
  ])
})
test('解析提示词带最近上下文：让模型把「结论/这个」整理成能直接发出的正文', () => {
  const withCtx = relay.buildParseTask('把结论发给张三', [
    { who: '跃总', text: '联调结论：扫码走闸机侧，今天已修' },
  ])
  assert.match(withCtx, /上下文/)
  assert.match(withCtx, /联调结论：扫码走闸机侧/, '上下文原文要进提示词，否则「结论」无从指代')
  assert.match(withCtx, /整理成能独立看懂的一段话/)

  const noCtx = relay.buildParseTask('把结论发给张三')
  assert.doesNotMatch(noCtx, /上下文（从旧到新/, '没有上下文时不要凭空加一段')
})