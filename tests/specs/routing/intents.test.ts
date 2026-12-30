import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import type { Event } from '../../../src/domain/types.ts'
import { eventId } from '../../../src/kernel/ids.ts'
import { evaluateIntent, loadIntentRules, type IntentRuleset } from '../../../src/plugin-kit/intents.ts'

function rulesFrom(yaml: string): IntentRuleset {
  const file = join(mkdtempSync(join(tmpdir(), 'lingcub-intents-')), 'intents.yaml')
  writeFileSync(file, yaml)
  return loadIntentRules(file)
}

function ev(over: Partial<Event> = {}): Event {
  const externalId = over.externalId ?? 'm1'
  return {
    id: eventId('source-feishu-im', externalId),
    source: 'source-feishu-im',
    externalId,
    receivedAt: '2026-11-13T09:00:00.000Z',
    occurredAt: '2026-11-13T09:00:00.000Z',
    actor: { id: 'ou_1', name: 'Yue' },
    channel: { kind: 'dm', id: 'oc_dm' },
    text: '帮我开个窗口，改登录页',
    raw: {},
    ...over,
  }
}

test('私聊里的建窗指令判成 create-window，并记下命中的规则', () => {
  const rs = rulesFrom(`
rules:
  - id: dm-create-window
    when: { channelKinds: [dm], textMatches: '(帮我开|开个窗口)' }
    then: { intent: create-window, confidence: 0.9, note: 建窗指令 }
`)
  const d = evaluateIntent(rs, ev())
  assert.equal(d?.intent, 'create-window')
  assert.equal(d?.byRule, 'dm-create-window')
  assert.equal(d?.confidence, 0.9)
  assert.equal(d?.note, '建窗指令')
})

test('同一张表服务多个来源：sources 谓词决定谁命中', () => {
  const rs = rulesFrom(`
rules:
  - id: feishu-consult
    when: { sources: [source-feishu-im], textMatches: '总结' }
    then: { intent: consult, confidence: 0.8 }
  - id: dingtalk-consult
    when: { sources: [source-dingtalk], textMatches: '总结' }
    then: { intent: consult, confidence: 0.7 }
`)
  assert.equal(evaluateIntent(rs, ev({ text: '总结一下今天的消息' }))?.byRule, 'feishu-consult')
  assert.equal(
    evaluateIntent(rs, ev({ source: 'source-dingtalk', text: '总结一下今天的消息' }))?.byRule,
    'dingtalk-consult',
  )
  // 来源不在任何规则里 → 不命中，交给模型兜底
  assert.equal(evaluateIntent(rs, ev({ source: 'source-dingtalk-sent', text: '总结一下' })), null)
})

test('渠道谓词按 channelKinds 精确匹配，群消息不命中私聊规则', () => {
  const rs = rulesFrom(`
rules:
  - id: dm-only
    when: { channelKinds: [dm], textMatches: '开个窗口' }
    then: { intent: create-window, confidence: 0.9 }
`)
  assert.equal(evaluateIntent(rs, ev())?.intent, 'create-window')
  assert.equal(
    evaluateIntent(rs, ev({ channel: { kind: 'group', id: 'oc_group' } })),
    null,
    '群消息不该被私聊规则命中',
  )
})

test('首个命中即停：两条都能匹配时只认第一条', () => {
  const rs = rulesFrom(`
rules:
  - id: first
    when: { channelKinds: [dm] }
    then: { intent: consult, confidence: 1 }
  - id: second
    when: { textMatches: '开个窗口' }
    then: { intent: create-window, confidence: 1 }
`)
  assert.equal(evaluateIntent(rs, ev())?.byRule, 'first')
  assert.equal(evaluateIntent(rs, ev())?.intent, 'consult')
})

test('都不命中返回 null（留给模型兜底），不是 none', () => {
  const rs = rulesFrom(`
rules:
  - id: dm-create-window
    when: { channelKinds: [dm], textMatches: '开个窗口' }
    then: { intent: create-window, confidence: 0.9 }
`)
  assert.equal(evaluateIntent(rs, ev({ text: '今天天气不错' })), null)
})

test('intent=none 可以被规则显式表达（例如黑名单式的「被叫停」）', () => {
  const rs = rulesFrom(`
rules:
  - id: quiet
    when: { textMatches: '^别管了$' }
    then: { intent: none, confidence: 1 }
`)
  assert.equal(evaluateIntent(rs, ev({ text: '别管了' }))?.intent, 'none')
})

test('threadRoot 只命中「新话题的第一条消息」：话题内回复和普通群消息都不算', () => {
  const rs = rulesFrom(`
rules:
  - id: group-topic
    when: { channelKinds: [group], threadRoot: true }
    then: { intent: create-window, confidence: 0.85 }
`)
  const group = { kind: 'group' as const, id: 'oc_group' }
  // 话题群里新开一个话题：有 threadId、没有 rootId
  assert.equal(
    evaluateIntent(rs, ev({ channel: group, threadId: 'omt_1', text: '专利申请' }))?.byRule,
    'group-topic',
  )
  // 话题内回复：带 rootId，指向那个话题的根消息
  assert.equal(evaluateIntent(rs, ev({ channel: group, threadId: 'omt_1', rootId: 'om_root', text: '专利申请' })), null)
  // 普通群消息（非话题群）：threadId 与 rootId 都没有
  assert.equal(evaluateIntent(rs, ev({ channel: group, text: '专利申请' })), null)
  // 私聊即使带 threadId 也不命中：规则自己限定了 group
  assert.equal(evaluateIntent(rs, ev({ threadId: 'omt_1', text: '专利申请' })), null)
})

test('加载期校验：id 重复、非法正则、空谓词、未知键、未知意图都报错', () => {
  assert.throws(
    () =>
      rulesFrom(`
rules:
  - id: dup
    when: { always: true }
    then: { intent: none, confidence: 1 }
  - id: dup
    when: { channelKinds: [dm] }
    then: { intent: none, confidence: 1 }
`),
    /规则 id 重复/,
  )
  assert.throws(
    () =>
      rulesFrom(`
rules:
  - id: bad-re
    when: { textMatches: '(' }
    then: { intent: consult, confidence: 1 }
`),
    /不是合法正则/,
  )
  assert.throws(
    () =>
      rulesFrom(`
rules:
  - id: empty
    when: {}
    then: { intent: none, confidence: 1 }
`),
    /至少要有一个谓词|规则/,
  )
  assert.throws(
    () =>
      rulesFrom(`
rules:
  - id: typo
    when: { source: source-feishu-im }
    then: { intent: none, confidence: 1 }
`),
    /规则|Expected|Unrecognized|invalid/i,
  )
  assert.throws(
    () =>
      rulesFrom(`
rules:
  - id: bad-intent
    when: { always: true }
    then: { intent: open-window, confidence: 1 }
`),
    /规则|Expected|Invalid|invalid/i,
  )
})

test('仓库自带的 config/intents.yaml 能加载，且四桶都在合法枚举里', () => {
  const rs = loadIntentRules(resolve('config/intents.yaml'))
  assert.ok(rs.rules.length >= 1)
  for (const r of rs.rules) {
    assert.ok(['create-window', 'consult', 'relay', 'none'].includes(r.then.intent))
  }
  // 真实配置必须覆盖三个动作桶：建窗、咨询、代发。缺一个，那类消息就只剩模型兜底。
  const covered = new Set(rs.rules.map((r) => r.then.intent))
  for (const want of ['create-window', 'consult', 'relay']) {
    assert.ok(covered.has(want), `config/intents.yaml 缺 ${want} 规则`)
  }
})
