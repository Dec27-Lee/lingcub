import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { BUSY_WINDOW_MS, turnFacts } from '../../../src/kernel/turn-facts.ts'

const SID = 'exec-facts'

/**
 * 造一个最小的 claude 转录。
 * `textInTurn`：本轮有没有助手正文（false = 报错打断，模型还没产出就断了）。
 */
function fixture(opts: { title?: string; quietMs?: number; textInTurn?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'lingcub-facts-'))
  const proj = join(dir, 'proj')
  mkdirSync(proj, { recursive: true })
  const file = join(proj, `${SID}.jsonl`)
  const t0 = Date.now() - 60_000
  const lines = [
    JSON.stringify({ type: 'user', uuid: 'u1', timestamp: new Date(t0).toISOString(), message: { content: [{ type: 'text', text: '把这活干完' }] } }),
  ]
  if (opts.textInTurn !== false) {
    lines.push(
      JSON.stringify({ type: 'assistant', timestamp: new Date(t0 + 1000).toISOString(), message: { content: [{ type: 'text', text: '上一句正常收尾' }] } }),
    )
  }
  if (opts.title) lines.push(JSON.stringify({ type: 'ai-title', aiTitle: opts.title, sessionId: SID }))
  writeFileSync(file, lines.join('\n') + '\n')
  if (opts.quietMs !== undefined) {
    const at = new Date(Date.now() - opts.quietMs)
    utimesSync(file, at, at)
  }
  return { dir, file }
}

test('会话事实：本轮还没正文时用标题顶上（报错打断的轮次就长这样）', () => {
  const f = fixture({ title: 'API Error 响应中断', textInTurn: false })
  try {
    const facts = turnFacts({ executor: 'claude', sessionId: SID }, Date.now(), { projectsDir: f.dir })
    assert.ok(facts, '有转录就该有事实')
    assert.equal(facts!.text, '', '本轮没有正文')
    assert.equal(facts!.title, 'API Error 响应中断', '报错只落在标题里，要带出来')
    assert.equal(facts!.busy, true)
    assert.equal(facts!.idleSeconds, undefined, '在跑时不给「安静多久」')
    assert.ok(Number(facts!.busySeconds) > 0, '在跑时给「跑了多久」')
  } finally {
    rmSync(f.dir, { recursive: true, force: true })
  }
})

test('会话事实：本轮有正文就不看标题（标题会停在上一轮报错上，别误判）', () => {
  const f = fixture({ title: 'API Error 响应中断' })
  try {
    const facts = turnFacts({ executor: 'claude', sessionId: SID }, Date.now(), { projectsDir: f.dir })
    assert.equal(facts!.text, '上一句正常收尾')
    assert.equal(facts!.title, undefined, '有正文时标题不参与比对')
  } finally {
    rmSync(f.dir, { recursive: true, force: true })
  }
})

test('会话事实：转录安静超过窗口 → 判成停了，给安静秒数', () => {
  const f = fixture({ quietMs: BUSY_WINDOW_MS + 210_000 })
  try {
    const facts = turnFacts({ executor: 'claude', sessionId: SID }, Date.now(), { projectsDir: f.dir })
    assert.equal(facts!.busy, false)
    assert.ok(Number(facts!.idleSeconds) > BUSY_WINDOW_MS / 1000, `idleSeconds=${facts!.idleSeconds}`)
    assert.equal(facts!.busySeconds, undefined, '停了就不给「跑了多久」')
    assert.equal(facts!.text, '上一句正常收尾')
  } finally {
    rmSync(f.dir, { recursive: true, force: true })
  }
})

test('会话事实：没有转录或没有会话 id → null（交给调用方退回库里的记录）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lingcub-facts-empty-'))
  try {
    assert.equal(turnFacts({ executor: 'claude', sessionId: 'nope' }, Date.now(), { projectsDir: dir }), null)
    assert.equal(turnFacts({ executor: 'claude' }, Date.now(), { projectsDir: dir }), null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
