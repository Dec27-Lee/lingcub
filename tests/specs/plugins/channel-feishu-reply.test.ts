/**
 * 飞书回执的两种回法：群里「回到话题」（--reply-in-thread），私聊「引用但不建话题」。
 *
 * 这个判据用 dryRun 跑真实 send 路径：预演会把渲染后的 argv 记成一行日志，直接看参数里有没有
 * `--reply-in-thread`，比断言模板常量更接近真实行为。
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as feishu from '../../../src/plugins/channel-feishu/index.ts'
import type { Action } from '../../../src/domain/types.ts'

interface Harness {
  logs: string[]
  channel: { send: (a: Action, key: string) => Promise<unknown>; sendCard: (a: unknown, key: string) => Promise<unknown> }
}

function mount(): Harness {
  const logs: string[] = []
  let channel: unknown
  const ctx = {
    // dryRun：只把渲染后的参数写成日志，不真的调 CLI
    config: feishu.manifest.config.parse({ dryRun: true, binary: 'lark-cli', defaultChatId: 'oc_ctrl' }),
    log: (_lv: string, msg: string) => logs.push(msg),
    register: (c: unknown) => {
      channel = c
    },
    registerPort: (c: unknown) => {
      channel = c
    },
    has: () => false,
    call: async () => undefined,
    submit: async () => ({}),
    provide: () => {},
    on: () => {},
    emit: () => {},
    until: () => () => {},
  } as never
  feishu.setup(ctx)
  assert.ok(channel, 'setup 没有注册 channel')
  return { logs, channel: channel as Harness['channel'] }
}

const reply = (over: Partial<Action> = {}): Action =>
  ({ kind: 'reply_only', text: '回一句', chatId: 'oc_dm', replyTo: 'om_x', ...over }) as Action

test('私聊回执（inThread:false）：引用原消息但不带 --reply-in-thread', async () => {
  const h = mount()
  await h.channel.send(reply({ inThread: false }), 'k1')
  const line = h.logs.find((l) => l.includes('[预演] 发文本')) ?? ''
  assert.match(line, /--message-id om_x/, '要引用原消息，用户才看得出回的是哪条')
  assert.doesNotMatch(line, /--reply-in-thread/, '私聊不该建话题')
})

test('群里/话题回执（默认）：仍然 --reply-in-thread 回到话题里', async () => {
  const h = mount()
  await h.channel.send(reply(), 'k2')
  const line = h.logs.find((l) => l.includes('[预演] 发文本')) ?? ''
  assert.match(line, /--message-id om_x/)
  assert.match(line, /--reply-in-thread/, '群里的回复要进话题流')
})

test('私聊发卡（inThread:false）：同样引用但不建话题', async () => {
  const h = mount()
  await h.channel.sendCard({ chatId: 'oc_dm', replyTo: 'om_x', inThread: false, card: { title: '自检卡', status: 'running', lines: ['x'] } }, 'k3')
  const line = h.logs.find((l) => l.includes('[预演] 发卡')) ?? ''
  assert.match(line, /--message-id om_x/)
  assert.doesNotMatch(line, /--reply-in-thread/)
})
