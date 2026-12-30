import assert from 'node:assert/strict'
import { test } from 'node:test'
import { keepaliveDue } from '../../../src/plugins/channel-feishu/index.ts'

const HOUR = 3_600_000

test('从没跑过（0 或非法值）算到期：启动后第一次一定跑', () => {
  assert.equal(keepaliveDue(0, 1_000_000, 12), true)
  assert.equal(keepaliveDue(Number.NaN, 1_000_000, 12), true)
  assert.equal(keepaliveDue(-1, 1_000_000, 12), true)
})

test('没到窗口不跑：11 小时前跑过、窗口 12 小时 → 还没到期', () => {
  const now = 100 * HOUR
  assert.equal(keepaliveDue(now - 11 * HOUR, now, 12), false)
})

test('到窗口就跑：正好 12 小时与超过 12 小时都算到期', () => {
  const now = 100 * HOUR
  assert.equal(keepaliveDue(now - 12 * HOUR, now, 12), true)
  assert.equal(keepaliveDue(now - 30 * HOUR, now, 12), true)
})

test('窗口按配置走，不是写死 12 小时', () => {
  const now = 100 * HOUR
  assert.equal(keepaliveDue(now - 2 * HOUR, now, 1), true)
  assert.equal(keepaliveDue(now - 2 * HOUR, now, 24), false)
})

test('时钟回拨（lastAt 在未来）：不跑，避免反复触发', () => {
  const now = 100 * HOUR
  assert.equal(keepaliveDue(now + 5 * HOUR, now, 12), false)
})
