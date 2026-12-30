import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildRouteTask, parseRouteOutput } from '../../../src/plugins/capability-ai/index.ts'

const event = {
  id: 'ev-1',
  source: 'source-feishu-im',
  externalId: 'm-1',
  occurredAt: '2026-11-13T09:20:00.000Z',
  actor: { id: 'ou_1', name: '他们叫我跃总' },
  channel: { kind: 'dm', id: 'oc_dm' },
  text: '把昨天联调结论发给张三',
}

test('解析意图 JSON：干净输出直接取四桶之一', () => {
  const r = parseRouteOutput('{"intent":"relay","confidence":0.86,"rationale":"要求转达给张三"}')
  assert.deepEqual(r, { intent: 'relay', confidence: 0.86, rationale: '要求转达给张三' })
})

test('解析意图 JSON：容忍 ```json 围栏与前后废话，且压平日志换行', () => {
  const r = parseRouteOutput(
    '好的，判断如下：\n```json\n{"intent":"consult","confidence":0.7,"rationale":"  要查\\n历史  "}\n```',
  )
  assert.equal(r?.intent, 'consult')
  assert.equal(r?.rationale, '要查 历史')
})

test('解析意图 JSON：不在四桶里的意图、缺字段、超范围置信度一律判不出', () => {
  assert.equal(parseRouteOutput('{"intent":"open-window","confidence":0.9,"rationale":"x"}'), undefined)
  assert.equal(parseRouteOutput('{"intent":"consult","rationale":"x"}'), undefined)
  assert.equal(parseRouteOutput('{"intent":"consult","confidence":1.4,"rationale":"x"}'), undefined)
  assert.equal(parseRouteOutput('{"intent":"consult","confidence":0.5,"rationale":"   "}'), undefined)
  assert.equal(parseRouteOutput('完全不是 JSON'), undefined)
})

test('意图任务正文：带来源与发送人，不带历史（判意图不需要）', () => {
  const task = buildRouteTask(event, '# 意图路由提示词')
  assert.match(task, /把昨天联调结论发给张三/)
  assert.match(task, /source-feishu-im/)
  assert.match(task, /他们叫我跃总/)
  assert.match(task, /# 意图路由提示词/)
  assert.doesNotMatch(task, /同一会话的最近聊天记录/)
})

test('意图任务正文：空消息给出显式占位，不让模型面对空字符串', () => {
  const task = buildRouteTask({ ...event, text: '   ' }, 'p')
  assert.match(task, /（空\/媒体消息）/)
})

test('意图任务正文：消息包在边界标签里，并明确「只判定不要回答」', () => {
  // 2026-11-18 实测：模型看到「有哪些工作区可以开窗口」直接把配置表列了出来，判定作废。
  const task = buildRouteTask(event, 'p')
  assert.match(task, /<message>[\s\S]*把昨天联调结论发给张三[\s\S]*<\/message>/, '消息必须落在 <message> 边界内')
  assert.match(task, /不要回答/, '标题要写明只判定')
  assert.match(task, /只输出一行 JSON/, '末尾要再压一次输出格式')
})
