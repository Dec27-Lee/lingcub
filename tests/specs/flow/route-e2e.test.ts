/**
 * 装配级验证：一条飞书私聊消息的分析结果进来，真实事件总线 + 真实插件装配后
 * 应该走到 consult 出口并回到那个 p2p 会话，且控制台不再弹执行器卡。
 *
 * 与 `plugins/scenario-consult.test.ts` 的分工：那边直接 setup 单个插件、能力全桩；
 * 这边走 `assembleV2` + `EventLog`，验证「装配后还接得上」——单测绿但装配不工作是最常见的坑。
 */

import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { test } from 'node:test'
import * as consult from '../../../src/plugins/scenario-consult/index.ts'
import * as consoleScene from '../../../src/plugins/scenario-console/index.ts'
import * as distribution from '../../../src/plugins/scenario-distribution/index.ts'
import * as analysis from '../../../src/plugins/scenario-analysis/index.ts'
import * as relay from '../../../src/plugins/scenario-relay/index.ts'
import { Capabilities } from '../../../src/kernel/capabilities.ts'
import { ConfigSchema, type Config } from '../../../src/kernel/config.ts'
import { createEffectRouter } from '../../../src/kernel/effect-router.ts'
import { EventLog } from '../../../src/kernel/event-log.ts'
import { registerKernelCapabilities } from '../../../src/kernel/kernel-capabilities.ts'
import { Outbox } from '../../../src/kernel/outbox.ts'
import { createDeliver } from '../../../src/kernel/pipeline.ts'
import { assembleV2 } from '../../../src/kernel/plugin-v2/index.ts'
import { createGate } from '../../../src/kernel/policy.ts'
import { openStore } from '../../../src/kernel/store.ts'
import type { Channel } from '../../../src/domain/ports.ts'
import type { Event } from '../../../src/domain/types.ts'
import type { Ports } from '../../../src/kernel/wiring.ts'
import type { Ruleset } from '../../../src/routing/rules.ts'

const silent = (): void => {}
const rules: Ruleset = { rules: [], allowlist: { groups: [], people: [], keywords: [] } }

function intentsFile(yaml: string): string {
  const file = join(mkdtempSync(join(tmpdir(), 'lingcub-route-e2e-')), 'intents.yaml')
  writeFileSync(file, yaml)
  return file
}

function event(): Event {
  return {
    id: 'ev-dm-consult',
    source: 'source-feishu-im',
    externalId: 'om_dm_1',
    receivedAt: '2026-11-13T05:30:00.000Z',
    occurredAt: '2026-11-13T05:30:00.000Z',
    actor: { id: 'ou_yue', name: '跃总' },
    channel: { kind: 'dm', id: 'oc_dm_p2p' },
    text: '帮我查一下昨天钉钉群里谁提过扫码异常',
    raw: {},
  }
}

async function setup() {
  const store = openStore(':memory:')
  const config: Config = ConfigSchema.parse({
    store: { path: ':memory:' },
    mode: 'auto',
    channels: { feishu: { plugin: 'channel-feishu', defaultChatId: 'oc_ctrl' } },
    scenarios: {
      // 没配置段的 v2 插件不会被装配（assembleV2 只看 plugins/scenarios 段），所以分析层也要显式写
      analysis: { plugin: 'scenario-analysis', enabled: true },
      distribution: {
        plugin: 'scenario-distribution',
        enabled: true,
        rules: [{ id: 'dm-card', when: { channelKinds: ['dm'] }, targets: ['feishu-card'] }],
        intents: {
          path: intentsFile(`
rules:
  - id: dm-consult
    when: { channelKinds: [dm], textMatches: '(查一下|查下)' }
    then: { intent: consult, confidence: 0.8 }
  - id: dm-relay
    when: { channelKinds: [dm], textMatches: '(发给|转达)' }
    then: { intent: relay, confidence: 0.8 }
  - id: dm-window
    when: { channelKinds: [dm], textMatches: '(开个窗口|开个窗|建个窗)' }
    then: { intent: create-window, confidence: 0.8 }
`),
          sources: ['source-feishu-im'],
          fallback: 'none',
        },
      },
      consult: { plugin: 'scenario-consult', enabled: true, contextTools: [], maxChars: 200 },
      relay: { plugin: 'scenario-relay', enabled: true, dingtalkSearchTool: 'dingtalk.person-search' },
      console: { plugin: 'scenario-console', enabled: true, openOnMessage: true, openOn: 'intent' },
    },
  })

  const texts: { chatId?: string; text?: string }[] = []
  const cards: unknown[] = []
  const channel = {
    async send(a: { chatId?: string; text?: string }) {
      texts.push(a)
      return { status: 'sent' }
    },
    async sendCard(a: unknown) {
      cards.push(a)
      return { status: 'sent', messageId: `om_card_${cards.length}` }
    },
    async pinMessage() {},
  } as unknown as Channel


  // 钉钉出站走发件箱的 transport_send：它按**插件 id** 取端口，所以要有一条 channel-dingtalk 端口，
  // 否则线上/测试都会「频道插件未就绪」死信（真实插件用 ctx.registerPort 注册，测试里手工放一份）。
  const dingSent: { text?: string; target?: unknown }[] = []
  const dingtalkChannel = {
    async send() {
      return { status: 'sent' }
    },
    async sendCard() {
      return { status: 'sent', messageId: 'om_ding_card' }
    },
    async pinMessage() {},
    async sendTransport(a: { text?: string; target?: unknown }) {
      dingSent.push(a)
      return { messageId: 'om_dingtalk_sent' }
    },
  }
  const ports = {
    sources: new Map(),
    channels: new Map([
      ['channel-feishu', channel],
      ['channel-dingtalk', dingtalkChannel],
    ]),
    classifiers: new Map(),
    executors: new Map(),
  } as unknown as Ports

  const eventLog = new EventLog(store, { log: silent })
  const outbox = new Outbox(store, createDeliver({ ports, config, projects: { workspaces: [] }, store, log: silent }), {
    log: silent,
  })
  const capabilities = new Capabilities(store, {
    log: silent,
    gate: createGate({ config, store, log: silent }),
    enqueue: createEffectRouter({ store, outbox, config, projects: { workspaces: [] } }),
  })
  registerKernelCapabilities({ capabilities, config, projects: { workspaces: [] }, rules, ports, store, log: silent })

  // 只有模型与查询是桩：其余全是真实内核能力（state.* / notify.*）
  const asked: string[] = []
  capabilities.provide(
    { name: 'ai.ask', effect: 'none', input: z.any(), output: z.any() },
    (async (input: { task: string }) => {
      asked.push(input.task)
      // 三个场景共用 ai.ask：按提示词认出是谁在问（consult 的计划/答复、relay 的拆解）
      if (input.task.includes('## 检索到的资料')) return { text: '结论：昨天中台组讨论过扫码异常，卡在闸机侧。' }
      if (input.task.includes('## 他说的话')) return { text: '在呢，有事说。' }
      if (input.task.includes('## 可用的检索工具')) {
        return {
          text: JSON.stringify({
            queries: [{ tool: 'dingtalk.chat-history', params: { openConversationId: 'cidX', limit: '20' }, why: '看群历史' }],
          }),
        }
      }
      return { text: JSON.stringify({ channel: 'dingtalk', name: '张三', body: '联调结论：扫码走闸机侧，今天已修。' }) }
    }) as never,
    { provider: 'capability-ai' },
  )
  capabilities.provide(
    { name: 'query.list', effect: 'none', input: z.any(), output: z.any() },
    (() => [{ name: 'dingtalk.chat-history', description: '读群历史', params: ['openConversationId', 'limit'], verified: true }]) as never,
    { provider: 'capability-query' },
  )
  const queried: string[] = []
  // 只要「能力在册」：真实发送走发件箱 → ports.channels['channel-dingtalk'].sendTransport，
  // 这个实现不会被调用（这也是为什么它可以是空的）。
  capabilities.provide(
    { name: 'transport.dingtalk.direct', effect: 'message', input: z.any(), output: z.any() },
    (() => ({ externalId: 'om_unused' })) as never,
    { provider: 'channel-dingtalk' },
  )
  capabilities.provide(
    { name: 'query.run', effect: 'none', input: z.any(), output: z.any() },
    ((input: { tool: string }) => {
      queried.push(input.tool)
      if (input.tool.includes('person-search') || input.tool.includes('contact-search')) {
        return {
          code: 0,
          stdout: JSON.stringify({
            ok: true,
            data: { users: [{ openDingTalkId: 'Ddabcdefghij0123456789', userId: '022301242521301164', name: '张三', title: '中台' }] },
          }),
        }
      }
      return { code: 0, stdout: '群历史：扫码异常、闸机、昨天 18:20' }
    }) as never,
    { provider: 'capability-query' },
  )

  // 分析层的模型调用也桩掉：这样 message.received → message.analyzed 这一段也能离线跑通
  const summarized: unknown[] = []
  capabilities.provide(
    { name: 'ai.summarize', effect: 'none', input: z.any(), output: z.any() },
    ((input: unknown) => {
      summarized.push(input)
      return { summary: '昨天中台组提过扫码异常', urgency: 'normal', model: 'stub' }
    }) as never,
    { provider: 'capability-ai' },
  )

  const asm = await assembleV2(
    [
      { manifest: analysis.manifest, module: analysis },
      { manifest: distribution.manifest, module: distribution },
      { manifest: relay.manifest, module: relay },
      { manifest: consult.manifest, module: consult },
      { manifest: consoleScene.manifest, module: consoleScene },
    ],
    { config, log: silent, eventLog, capabilities },
  )
  return { store, eventLog, outbox, asm, texts, cards, asked, queried, summarized, dingSent }
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

test('装配级：私聊消息 → 意图 consult → 检索 → 回那个 p2p 会话，且不弹执行器卡', async () => {
  const s = await setup()
  try {
    const ev = event()
    // 分析层产物直接投进总线：这条用例验的是「分析之后」的路由与出口
    s.eventLog.append({
      id: `analysis:${ev.id}`,
      kind: 'message.analyzed',
      source: 'scenario-analysis',
      subject: ev.channel.id,
      payload: { event: ev, analysis: { eventId: ev.id, summary: '扫码异常', status: 'ok', contextCount: 0 } },
    })

    // consult 的 handler 只入队，实际作业后台跑：等到有回执为止（最多 5s）
    for (let i = 0; i < 50; i++) {
      await s.eventLog.tick()
      await s.outbox.tick()
      if (s.texts.length) break
      await sleep(100)
    }

    assert.deepEqual(s.queried, ['dingtalk.chat-history'], '应该按检索计划真跑一次查询')
    assert.equal(s.asked.length, 2, '两段式：一次出计划、一次写答复')
    assert.equal(s.cards.length, 0, 'intent=consult 不该弹执行器卡')

    const reply = s.texts.find((t) => t.chatId === 'oc_dm_p2p')
    assert.ok(reply, `回执应该发回那个 p2p 会话，实际：${JSON.stringify(s.texts)}`)
    assert.match(String(reply?.text), /扫码异常/)
  } finally {
    await s.asm.stop()
    s.store.close()
  }
})

test('全链离线：message.received → 分析 → 意图 → consult → 回 p2p', async () => {
  const s = await setup()
  try {
    const ev = event()
    // 这条投的是**入站事件**本身：后续分析、路由、出口都是真实插件在跑
    s.eventLog.append({ id: `msg:${ev.id}`, kind: 'message.received', source: ev.source, subject: ev.channel.id, payload: ev })

    for (let i = 0; i < 80; i++) {
      await s.eventLog.tick()
      await s.outbox.tick()
      if (s.texts.length) break
      await sleep(100)
    }

    assert.equal(s.summarized.length >= 1, true, '分析层应该真的被调用一次')
    assert.deepEqual(s.queried, ['dingtalk.chat-history'], '分析产物应该继续走到检索')
    assert.equal(s.cards.length, 0, '全程不该弹执行器卡')
    const reply = s.texts.find((t) => t.chatId === 'oc_dm_p2p')
    assert.ok(reply, `回执应该发回那个 p2p 会话，实际：${JSON.stringify(s.texts)}`)
  } finally {
    await s.asm.stop()
    s.store.close()
  }
})

test('装配级 relay：出草稿 → 回「发」才真发（走发件箱 transport_send），重复「发」不重发', async () => {
  const s = await setup()
  try {
    const ev = { ...event(), id: 'ev-dm-relay', externalId: 'om_dm_relay', text: '把这次联调的结论发给张三' }
    s.eventLog.append({
      id: `analysis:${ev.id}`,
      kind: 'message.analyzed',
      source: 'scenario-analysis',
      subject: ev.channel.id,
      payload: { event: ev, analysis: { eventId: ev.id, summary: '转达结论', status: 'ok', contextCount: 0 } },
    })

    const pump = async (until: () => boolean): Promise<void> => {
      for (let i = 0; i < 60; i++) {
        await s.eventLog.tick()
        await s.outbox.tick()
        if (until()) return
        await sleep(100)
      }
    }

    await pump(() => s.texts.some((t) => /【草稿·未发送】/.test(String(t.text))))
    const draft = s.texts.find((t) => /【草稿·未发送】/.test(String(t.text)))
    assert.ok(draft, `应该先出草稿，实际：${JSON.stringify(s.texts)}`)
    assert.match(String(draft?.text), /张三/)
    assert.equal(s.dingSent.length, 0, '没回「发」之前绝不能真发')

    const say = async (text: string, id: string): Promise<void> => {
      const confirm = { ...ev, id, externalId: `om_${id}`, text }
      s.eventLog.append({ id: `msg:${id}`, kind: 'message.received', source: confirm.source, subject: confirm.channel.id, payload: confirm })
      await pump(() => s.dingSent.length > 0)
    }

    await say('发', 'ev-dm-send')
    assert.equal(s.dingSent.length, 1, `回「发」应该正好发一次，实际：${JSON.stringify(s.dingSent)}`)
    assert.match(String(s.dingSent[0]?.text), /联调结论/)

    // 再点一次「发」：幂等，不许重复发
    await say('发', 'ev-dm-send2')
    assert.equal(s.dingSent.length, 1, '同一草稿重复「发」不能再发一次')
  } finally {
    await s.asm.stop()
    s.store.close()
  }
})

test('装配级 create-window：判出建窗才弹执行器卡', async () => {
  const s = await setup()
  try {
    const ev = { ...event(), id: 'ev-dm-window', externalId: 'om_dm_window', text: '开个窗口把登录页分页改掉' }
    s.eventLog.append({
      id: `analysis:${ev.id}`,
      kind: 'message.analyzed',
      source: 'scenario-analysis',
      subject: ev.channel.id,
      payload: { event: ev, analysis: { eventId: ev.id, summary: '建窗', status: 'ok', contextCount: 0 } },
    })
    for (let i = 0; i < 40; i++) {
      await s.eventLog.tick()
      await s.outbox.tick()
      if (s.cards.length) break
      await sleep(100)
    }
    assert.equal(s.cards.length, 1, `建窗意图应该弹一张执行器卡，实际：${JSON.stringify(s.cards)}`)
    assert.match(JSON.stringify(s.cards[0]), /选执行器/)
    assert.equal(s.texts.length, 0, '建窗路径不该回文本')
  } finally {
    await s.asm.stop()
    s.store.close()
  }
})

test('装配级收窄：闲聊（intent=none）不弹卡，但会回一句', async () => {
  const s = await setup()
  try {
    const ev = { ...event(), id: 'ev-dm-none', externalId: 'om_dm_none', text: '收到，我先记下' }
    s.eventLog.append({
      id: `analysis:${ev.id}`,
      kind: 'message.analyzed',
      source: 'scenario-analysis',
      subject: ev.channel.id,
      payload: { event: ev, analysis: { eventId: ev.id, summary: '闲聊', status: 'ok', contextCount: 0 } },
    })
    for (let i = 0; i < 60; i++) {
      await s.eventLog.tick()
      await s.outbox.tick()
      if (s.texts.length) break
      await sleep(100)
    }
    assert.equal(s.cards.length, 0, '收窄之后普通闲聊不该再弹执行器卡')
    assert.equal(s.texts.length, 1, `闲聊应该回一句（口径：none 也回），实际：${JSON.stringify(s.texts)}`)
    assert.match(String(s.texts[0]?.text), /在呢/)
    assert.deepEqual(s.queried, [], '不该发起检索')
  } finally {
    await s.asm.stop()
    s.store.close()
  }
})
