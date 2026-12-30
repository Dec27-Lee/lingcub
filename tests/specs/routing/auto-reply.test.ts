import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openStore } from '../../../src/kernel/store.ts'
import { test } from 'node:test'

import { ConfigSchema, loadConfig } from '../../../src/kernel/config.ts'
import {
  decideAutoReply,
  normalizePolicies,
  policyProblem,
  triggerHits,
  type Facts,
  type Policy,
} from '../../../src/routing/auto-reply.ts'

const stopped = (over: Partial<Facts> = {}): Facts => ({ busy: false, text: '改完了', idleSeconds: 0, ...over })

test('自动回复：策略从上往下，先命中的生效', () => {
  const policies: Policy[] = [
    { reply: '先这句', triggers: [{ when: 'stopped', match: [{ mode: 'contains', text: '改完了' }] }] },
    { reply: '后这句', triggers: [{ when: 'stopped' }] },
  ]
  assert.equal(decideAutoReply(policies, stopped())?.reply, '先这句')
})

test('自动回复：关掉的策略永不触发', () => {
  const policies: Policy[] = [
    { reply: '不该发', enabled: false, triggers: [{ when: 'stopped' }] },
    { reply: '该发', triggers: [{ when: 'stopped' }] },
  ]
  assert.equal(decideAutoReply(policies, stopped())?.reply, '该发')
})

test('自动回复：三种比对方式；正则写错当作不命中，不卡住其他条件', () => {
  const mk = (mode: 'prefix' | 'contains' | 'regex', text: string): Policy => ({
    reply: 'x',
    triggers: [{ when: 'stopped', match: [{ mode, text }] }],
  })
  assert.ok(decideAutoReply([mk('prefix', 'API Error')], stopped({ text: 'API Error: 429' })))
  assert.equal(decideAutoReply([mk('prefix', 'API Error')], stopped({ text: '前面还有字 API Error' })), null)
  assert.ok(decideAutoReply([mk('contains', 'rate limit')], stopped({ text: 'got RATE LIMIT here' })), '大小写不敏感')
  assert.ok(decideAutoReply([mk('regex', '\\d{3}')], stopped({ text: 'code 429' })))
  assert.equal(decideAutoReply([mk('regex', '([bad')], stopped({ text: 'anything' })), null, '正则写错 = 不命中')
})

test('自动回复：afterSeconds 要等够时间；busy 时不按「停下」判', () => {
  const p: Policy = { reply: '继续', triggers: [{ when: 'stopped', afterSeconds: 900 }] }
  assert.equal(decideAutoReply([p], stopped({ idleSeconds: 100 })), null, '还没安静够')
  assert.ok(decideAutoReply([p], stopped({ idleSeconds: 901 })))
  assert.equal(decideAutoReply([p], { busy: true, busySeconds: 5000 }), null, '正在跑的一轮不算停下')
})

test('自动回复：busy 时机按已跑时长判，且不看内容', () => {
  const p: Policy = { reply: '要不要我接着做', triggers: [{ when: 'busy', busySeconds: 1800 }] }
  assert.equal(decideAutoReply([p], { busy: true, busySeconds: 100 }), null)
  assert.ok(decideAutoReply([p], { busy: true, busySeconds: 1801 }))
  assert.equal(decideAutoReply([p], stopped()), null, '已经停了就不算 busy')
})

test('自动回复：busy 条件里填比对文本要报错（语义不对，别悄悄按错的跑）', () => {
  const bad: Policy = {
    reply: 'x',
    triggers: [{ when: 'busy', busySeconds: 60, match: [{ mode: 'contains', text: '啊' }] }],
  }
  assert.match(policyProblem(bad) ?? '', /busy 时不能填比对文本/)
  assert.equal(policyProblem({ reply: '', triggers: [{ when: 'stopped' }] }), '自动回复内容不能为空')
  assert.match(policyProblem({ reply: 'x', triggers: [] }) ?? '', /至少要配一个触发条件/)
})

test('自动回复事实：Stop 之后记为「停了」，投递之后记为「在跑」', () => {
  const store = openStore(':memory:')
  try {
    const t = new Date().toISOString()
    store.insertSession({
      id: 's1',
      chatId: 'oc_1',
      threadId: 'omt_1',
      title: 'x',
      executor: 'claude',
      workspace: 'w',
      sessionId: 'exec-1',
      status: 'active',
      createdAt: t,
      lastActiveAt: t,
    })
    store.markStopped('s1', '改完了')
    const f1 = store.sessionFacts('s1')!
    assert.equal(f1.lastText, '改完了')
    assert.ok(f1.lastStopAt, '要记下结束时间')

    // 冷却：同一个窗口冷却期内只自动回一次
    assert.equal(store.canAutoReply('s1', 60_000), true)
    store.markAutoReplied('s1')
    assert.equal(store.canAutoReply('s1', 60_000), false)
    assert.equal(store.canAutoReply('s1', 0), true)
  } finally {
    store.close()
  }
})

test('触发判据：不填比对文本就只看时机', () => {
  assert.ok(triggerHits({ when: 'stopped' }, stopped()))
  assert.equal(triggerHits({ when: 'stopped', match: [{ mode: 'contains', text: '没出现' }] }, stopped()), null)
})

test('自动回复策略规范化：去空白、丢空匹配行、afterSeconds=0 不落盘', () => {
  const out = normalizePolicies([
    {
      reply: '  继续  ',
      triggers: [
        {
          when: 'stopped',
          afterSeconds: 0,
          match: [
            { mode: 'prefix', text: '  API Error:  ' },
            { mode: 'contains', text: '   ' },
          ],
        },
      ],
    },
  ])
  assert.deepEqual(out, [
    { reply: '继续', enabled: true, triggers: [{ when: 'stopped', match: [{ mode: 'prefix', text: 'API Error:' }] }] },
  ])
  assert.equal(out[0]!.triggers[0]!.afterSeconds, undefined, '0 等于「一结束就判」，不写进配置')
})

test('自动回复策略规范化：整组只剩空行 → 条件退化成「只看时机」，不留空文本项', () => {
  const [p] = normalizePolicies([{ reply: 'x', triggers: [{ when: 'stopped', match: [{ mode: 'prefix', text: '  ' }] }] }])
  assert.equal(p!.triggers[0]!.match, undefined, '空文本项不能写进配置')
  assert.ok(decideAutoReply([p!], stopped({ text: '随便什么' })), '不填匹配文本 = 这类时机一律触发')
})

test('自动回复策略规范化：旧写法字符串按「包含」；写错的条件直接报错', () => {
  const [legacy] = normalizePolicies([{ reply: 'x', triggers: [{ when: 'stopped', match: 'API Error' }] }])
  assert.deepEqual(legacy!.triggers[0]!.match, [{ mode: 'contains', text: 'API Error' }])

  assert.deepEqual(normalizePolicies(undefined), [], '没有策略是合法的空表')
  assert.throws(() => normalizePolicies([{ reply: '  ', triggers: [{ when: 'stopped' }] }]), /自动回复内容不能为空/)
  assert.throws(() => normalizePolicies([{ reply: 'x', triggers: [] }]), /至少要配一个触发条件/)
  assert.throws(() => normalizePolicies([{ reply: 'x', triggers: [{ when: 'busy' }] }]), /必须填已跑多少秒/)
  assert.throws(
    () => normalizePolicies([{ reply: 'x', triggers: [{ when: 'busy', busySeconds: 60, match: [{ mode: 'contains', text: '啊' }] }] }]),
    /不能按内容匹配/,
  )
})

test('自动回复真的投进窗口：策略命中 → 发件箱 → 执行器 post（只发策略原话）', async () => {
  const { Outbox } = await import('../../../src/kernel/outbox.ts')
  const { createDeliver, Pipeline } = await import('../../../src/kernel/pipeline.ts')

  const store = openStore(':memory:')
  try {
    const t = new Date().toISOString()
    store.insertSession({
      id: 'sess-a',
      chatId: 'oc_1',
      threadId: 'omt_a',
      rootMessageId: 'om_root',
      title: '修订单分页',
      executor: 'dsh',
      workspace: 'w',
      sessionId: 'exec-a',
      status: 'active',
      createdAt: t,
      lastActiveAt: t,
    })
    // 这一轮已经结束（Stop 钩子会写这两个字段）
    store.markStopped('sess-a', '分页改好了')

    const posted: string[] = []
    const executor = {
      async start() {
        return { executor: 'dsh' as const, sessionId: 'x', workspace: 'w' }
      },
      async read() {
        return []
      },
      async stop() {},
      async post(_h: unknown, text: string) {
        posted.push(text)
      },
    }
    const ports = {
      sources: new Map(),
      classifiers: new Map(),
      executors: new Map([['executor-dsh', executor]]),
      channels: new Map(),
    }
    const config = {
      mode: 'auto',
      store: { path: ':memory:' },
      log: { level: 'info' },
      sources: {},
      channels: {},
      classifiers: {},
      rules: [],
      executor_policies: { dsh: { plugin: 'executor-dsh' } },
      sessions: { newTopicPolicy: 'judge', choiceTtlMs: 60_000, replyCooldownMs: 0, cardRefreshMs: 60_000 },
      auto_reply: {
        enabled: true,
        pollSeconds: 0.001,
        cooldownSeconds: 60,
        policies: [{ reply: '继续把剩下的改完', enabled: true, triggers: [{ when: 'stopped' }] }],
      },
      projects: { workspaces: [] },
    } as never

    const outbox = new Outbox(
      store,
      createDeliver({
        ports: ports as never,
        config: config as never,
        projects: { workspaces: [{ id: 'w', root: 'E:\\w' }] } as never,
        store,
        log: (() => {}) as never,
      }),
    )
    const pipeline = new Pipeline({
      store,
      outbox,
      config: config as never,
      projects: { workspaces: [{ id: 'w', root: 'E:\\w' }] } as never,
      rules: { rules: [] } as never,
      ports: ports as never,
      sessions: store,
      log: (() => {}) as never,
    })

    assert.equal(await pipeline.autoReplyTick(), 1, '策略应当命中一次')
    await outbox.tick()
    assert.equal(posted.length, 1, '应当投递一次')
    assert.equal(posted[0], '继续把剩下的改完', '只发策略里那句原话，不加任何前缀/说明')

    // 冷却期内不再发。先把「这一轮又安静着」这个事实再摆一次：
    // 否则刚投递过会被判成 busy（在跑的一轮不算停下），测到的就不是冷却而是状态。
    store.markStopped('sess-a', '分页改好了')
    await new Promise((r) => setTimeout(r, 20))
    assert.equal(await pipeline.autoReplyTick(), 0, '冷却期内不该再次命中')
    await outbox.tick()
    assert.equal(posted.length, 1, '冷却期内不该重复投递')
  } finally {
    store.close()
  }
})

test('默认配置：与参考项目一致，报错正文能直接命中', () => {
  // store.path 没有默认值（必填），其余全靠默认值
  const cfg = ConfigSchema.parse({ store: { path: ':memory:' } }).auto_reply
  assert.equal(cfg.enabled, true, '默认开着（参考项目 plugin.json 默认 enabled=true）')
  assert.equal(cfg.pollSeconds, 5)
  assert.equal(cfg.cooldownSeconds, 30, '参考项目 config.json 覆盖成 30 秒')
  assert.equal(cfg.policies.length, 2)

  const hit = (text: string) => decideAutoReply(cfg.policies, { busy: false, text, idleSeconds: 0 })?.reply ?? null
  assert.equal(hit('API Error: 500 upstream connect error'), '会话刚才卡住了，继续完成任务')
  assert.equal(hit('● API Error: The response stopped arriving.'), '会话刚才卡住了，继续完成任务', '正文里的报错不在行首也要命中')
  assert.equal(hit('[reasoning unavailable]'), '会话刚才卡住了，继续完成任务')
  // 报错只落在标题上（2026-11-30 实测那次）：本轮还没产出正文，标题写着「API Error 响应中断」
  assert.equal(
    decideAutoReply(cfg.policies, { busy: false, text: '', title: 'API Error 响应中断' })?.reply,
    '会话刚才卡住了，继续完成任务',
    '标题也要参与比对',
  )
  assert.equal(hit('这一轮正常收尾'), null, '不报错的收尾不该触发')

  // 第二条默认关：安静多久都不发；手动打开后要等够 15 分钟
  assert.equal(decideAutoReply(cfg.policies, { busy: false, text: '正常收尾', idleSeconds: 10_000 }), null)
  const turnedOn = cfg.policies.map((p, i) => (i === 1 ? { ...p, enabled: true } : p))
  assert.equal(decideAutoReply(turnedOn, { busy: false, text: '正常收尾', idleSeconds: 899 }), null)
  assert.equal(decideAutoReply(turnedOn, { busy: false, text: '正常收尾', idleSeconds: 901 })?.reply, '继续刚才那件事')

  // 仓库基线 yaml 必须和默认值同款：两边不一致就会「换台机器行为不一样」
  const yaml = loadConfig(fileURLToPath(new URL('../../../config/lingcub.yaml', import.meta.url)))
  assert.deepEqual(yaml.auto_reply, cfg)
})

/** 最小可跑的自动回复链路：一个执行器（只记录投递）+ 发件箱 + pipeline。 */
async function mountReplyPipeline(store: ReturnType<typeof openStore>, executor: 'dsh' | 'claude', policies: Policy[]) {
  const { Outbox } = await import('../../../src/kernel/outbox.ts')
  const { createDeliver, Pipeline } = await import('../../../src/kernel/pipeline.ts')
  const posted: string[] = []
  const port = {
    async start() {
      return { executor, sessionId: 'x', workspace: 'w' }
    },
    async read() {
      return []
    },
    async stop() {},
    async post(_h: unknown, text: string) {
      posted.push(text)
    },
  }
  const ports = {
    sources: new Map(),
    classifiers: new Map(),
    executors: new Map([[`executor-${executor}`, port]]),
    channels: new Map(),
  }
  const config = {
    mode: 'auto',
    store: { path: ':memory:' },
    log: { level: 'info' },
    sources: {},
    channels: {},
    classifiers: {},
    rules: [],
    executor_policies: { [executor]: { plugin: `executor-${executor}` } },
    sessions: { newTopicPolicy: 'judge', choiceTtlMs: 60_000, replyCooldownMs: 0, cardRefreshMs: 60_000 },
    auto_reply: { enabled: true, pollSeconds: 0.001, cooldownSeconds: 60, policies },
    projects: { workspaces: [] },
  } as never
  const projects = { workspaces: [{ id: 'w', root: 'E:\\w' }] } as never
  const outbox = new Outbox(
    store,
    createDeliver({ ports: ports as never, config, projects, store, log: (() => {}) as never }),
  )
  const pipeline = new Pipeline({
    store,
    outbox,
    config,
    projects,
    rules: { rules: [] } as never,
    ports: ports as never,
    sessions: store,
    log: (() => {}) as never,
  })
  return { pipeline, outbox, posted }
}

test('自动回复：报错那一轮 Stop 钩子没到，靠转录标题也能命中', async () => {
  const store = openStore(':memory:')
  const dir = mkdtempSync(join(tmpdir(), 'lingcub-tx-'))
  const projects = join(dir, 'proj')
  mkdirSync(projects, { recursive: true })
  const sid = 'exec-errturn'
  const file = join(projects, `${sid}.jsonl`)
  const t0 = Date.now() - 600_000
  // 实测形态：用户刚发了新指令、模型还没产出正文就断了，报错只落在标题里；Stop 钩子也没来
  writeFileSync(
    file,
    [
      JSON.stringify({ type: 'user', uuid: 'u1', timestamp: new Date(t0).toISOString(), message: { content: [{ type: 'text', text: '上一件事' }] } }),
      JSON.stringify({ type: 'assistant', timestamp: new Date(t0 + 5000).toISOString(), message: { content: [{ type: 'text', text: '上一句正常收尾' }] } }),
      JSON.stringify({ type: 'user', uuid: 'u2', timestamp: new Date(t0 + 60_000).toISOString(), message: { content: [{ type: 'text', text: '把这活干完' }] } }),
      JSON.stringify({ type: 'ai-title', aiTitle: 'API Error 响应中断', sessionId: sid }),
    ].join('\n') + '\n',
  )
  const quiet = new Date(Date.now() - 300_000)
  utimesSync(file, quiet, quiet) // 已经安静 5 分钟：不在跑
  const prev = process.env.LINGCUB_CLAUDE_PROJECTS_DIR
  process.env.LINGCUB_CLAUDE_PROJECTS_DIR = dir
  try {
    const t = new Date(t0).toISOString()
    store.insertSession({
      id: 'sess-err',
      chatId: 'oc_1',
      threadId: 'omt_e',
      title: 'API Error 响应中断',
      executor: 'claude',
      workspace: 'w',
      sessionId: sid,
      status: 'active',
      createdAt: t,
      lastActiveAt: t,
    })
    // 关键：**不** markStopped —— 模拟报错那轮 Stop 钩子没到（库里 last_text 还是上一轮）
    const { pipeline, outbox, posted } = await mountReplyPipeline(store, 'claude', [
      { reply: '继续把剩下的改完', enabled: true, triggers: [{ when: 'stopped', match: [{ mode: 'contains', text: 'API Error' }] }] },
    ])
    assert.equal(await pipeline.autoReplyTick(), 1, '转录标题里有 API Error，应当命中')
    await outbox.tick()
    assert.equal(posted.length, 1)
    assert.equal(posted[0], '继续把剩下的改完', '报错续跑也不带前缀，模型看到的只有这句话')
  } finally {
    if (prev === undefined) delete process.env.LINGCUB_CLAUDE_PROJECTS_DIR
    else process.env.LINGCUB_CLAUDE_PROJECTS_DIR = prev
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
