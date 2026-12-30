import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import * as consoleScene from '../../../src/plugins/scenario-console/index.ts'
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
import type { Ports } from '../../../src/kernel/wiring.ts'
import type { Ruleset } from '../../../src/routing/rules.ts'

const silent = (): void => {}
const rules: Ruleset = { rules: [], allowlist: { groups: [], people: [], keywords: [] } }

/** 真实存在的临时工作区：`state.session.history` 会剔掉 cwd 不存在的会话 */
const WS = mkdtempSync(join(tmpdir(), 'lingcub-ws-'))
const GONE = join(WS, 'deleted-sub')

interface SessionRow {
  sessionId: string
  cwd: string
  title: string
  lastActive: number
  userTurns: number
  running: boolean
}

function row(sessionId: string, over: Partial<SessionRow> = {}): SessionRow {
  return { sessionId, cwd: WS, title: '旧会话', lastActive: Date.now(), userTurns: 3, running: false, ...over }
}

interface SentCard {
  chatId: string
  replyTo?: string
  card: Record<string, unknown>
}

function buttonsOf(card: SentCard | undefined): { value: Record<string, string> }[] {
  const els = (card?.card as { elements?: { tag: string; actions?: { value: Record<string, string> }[] }[] })
    ?.elements
  return els?.find((e) => e.tag === 'action')?.actions ?? []
}

function appendAction(
  s: { eventLog: { append: (e: unknown) => unknown } },
  value: Record<string, string>,
): void {
  s.eventLog.append({
    id: `act-${value['k'] ?? 'x'}-${value['sid'] ?? value['workspaceId'] ?? ''}`,
    kind: 'card.action',
    source: 'source-feishu-card-v2',
    payload: {
      id: `evt-${value['k'] ?? 'x'}-${value['sid'] ?? value['workspaceId'] ?? ''}`,
      chatId: 'oc_ctrl',
      messageId: 'om_card',
      actorId: 'ou_1',
      action: value,
      rawAction: JSON.stringify(value),
    },
  })
}

async function setup(o: { sessions?: SessionRow[]; historyThrows?: boolean } = {}) {
  const store = openStore(':memory:')
  const config: Config = ConfigSchema.parse({
    store: { path: ':memory:' },
    mode: 'auto',
    channels: { feishu: { plugin: 'channel-feishu', defaultChatId: 'oc_ctrl' } },
    executor_policies: {
      claude: { plugin: 'executor-claude-fake', allowRoots: [WS] },
      dsh: { plugin: 'executor-dsh-fake', allowRoots: [WS] },
    },
    scenarios: { console: { plugin: 'scenario-console', enabled: true, openOnMessage: true } },
  })
  const cards: SentCard[] = []
  const texts: string[] = []
  const channel = {
    async send(a: { kind: string; text?: string }) {
      texts.push(a.text ?? a.kind)
      return { status: 'sent' }
    },
    async sendCard(a: SentCard) {
      cards.push(a)
      return { status: 'sent', messageId: `om_card_${cards.length}` }
    },
    async pinMessage() {},
  } as unknown as Channel
  const fake = (sessions: () => SessionRow[], throwing = false) => ({
    async start(): Promise<never> {
      throw new Error('不该被调用')
    },
    async read() {
      return []
    },
    async stop() {},
    async listSessions() {
      if (throwing) throw new Error('执行器挂了')
      return sessions()
    },
    async listLiveSessions() {
      return []
    },
  })
  const ports = {
    sources: new Map(),
    channels: new Map([['channel-feishu', channel]]),
    classifiers: new Map(),
    executors: new Map([
      ['executor-claude-fake', fake(() => o.sessions ?? [], o.historyThrows === true)],
      ['executor-dsh-fake', fake(() => [])],
    ]),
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
  const asm = await assembleV2([{ manifest: consoleScene.manifest, module: consoleScene }], {
    config,
    log: silent,
    eventLog,
    capabilities,
  })
  /** 只看发件箱里排了什么动作，不真投递（投递会去拉起执行器） */
  const pending = (): { kind?: string; work?: Record<string, unknown>; mode?: string }[] =>
    store.listOutbox('pending').map((r) => r.action as { kind?: string; work?: Record<string, unknown>; mode?: string })
  return { store, eventLog, outbox, capabilities, cards, texts, asm, pending }
}

const PICK = {
  k: 'pick',
  workspaceId: WS,
  exec: 'claude',
  chat: 'oc_ctrl',
  root: 'om_root',
  prompt: '订单分页',
  thread: 'th_1',
  src: 'source-feishu-im',
}

test('开窗向导第三步：选完工作区先问「新开还是接续」，不直接开窗', async () => {
  const s = await setup({ sessions: [row('old-1', { title: '昨天的会话' })] })
  try {
    appendAction(s, PICK)
    await s.eventLog.tick()
    await s.outbox.tick()
    assert.equal(s.pending().filter((a) => a.kind === 'open_session').length, 0, '有可接续会话时不该直接开窗')
    assert.equal(s.cards.length, 1, '应当只回一张二选一卡')
    assert.match(JSON.stringify(s.cards[0]?.card), /接着聊还是新开/)
    const [hist, fresh] = buttonsOf(s.cards[0])
    assert.equal(hist?.value['k'], 'hist', '第一个按钮是接续')
    assert.equal(fresh?.value['k'], 'fresh', '第二个按钮是新开')
    // 两个按钮都要带全第二步的上下文，否则后续没法再走一遍开窗
    for (const b of [hist, fresh]) {
      assert.equal(b?.value['workspaceId'], WS)
      assert.equal(b?.value['exec'], 'claude')
      assert.equal(b?.value['prompt'], '订单分页')
      assert.equal(b?.value['root'], 'om_root')
    }
    assert.match(JSON.stringify(s.cards[0]?.card), /接续已有会话（1 个）/)
  } finally {
    await s.asm.stop()
    s.store.close()
  }
})

test('开窗向导第三步「新开会话」：恰好一条 open_session，不含 resumeSessionId', async () => {
  const s = await setup({ sessions: [row('old-1')] })
  try {
    appendAction(s, { ...PICK, k: 'fresh' })
    await s.eventLog.tick()
    const opens = s.pending().filter((a) => a.kind === 'open_session')
    assert.equal(opens.length, 1, '新开只发一条开窗动作')
    assert.equal(opens[0]?.mode, 'terminal', 'claude 走终端窗口')
    assert.equal(opens[0]?.work?.['workspace'], WS)
    assert.equal(opens[0]?.work?.['resumeSessionId'], undefined, '新开不许带 resumeSessionId')
    assert.equal(s.cards.length, 0, '新开不再额外发卡')
  } finally {
    await s.asm.stop()
    s.store.close()
  }
})

test('开窗向导第三步「接续」：只列未在跑、非空、目录还在的会话', async () => {
  const s = await setup({
    sessions: [
      row('old-1', { title: '昨天的会话' }),
      row('busy-1', { title: '在跑的', running: true }),
      row('empty-1', { title: '', userTurns: 0 }),
      row('gone-1', { title: '目录没了', cwd: GONE }),
    ],
  })
  try {
    appendAction(s, { ...PICK, k: 'hist' })
    await s.eventLog.tick()
    await s.outbox.tick()
    assert.equal(s.cards.length, 1, '应当回一张接续卡')
    const buttons = buttonsOf(s.cards[0])
    assert.deepEqual(
      buttons.map((b) => b.value['sid']),
      ['old-1'],
      '在跑/空/目录已删的都不能进候选',
    )
    assert.equal(buttons[0]?.value['cwd'], WS, '候选的工作区要跟用户刚选的一致')
    assert.equal(buttons[0]?.value['k'], 'resume')
    assert.equal(buttons[0]?.value['rebind'], '', '新话题里没有可改绑的会话')
    assert.equal(buttons[0]?.value['src'], 'source-feishu-im', '接续也要带来源，结果才回得来')
    const body = JSON.stringify(s.cards[0]?.card)
    for (const gone of ['busy-1', 'empty-1', 'gone-1']) assert.doesNotMatch(body, new RegExp(gone))
  } finally {
    await s.asm.stop()
    s.store.close()
  }
})

test('state.session.history：空会话与目录已删的不进候选', async () => {
  // 查的是能力自己的判据：候选 cwd 与查询 cwd 完全一致，
  // 能不能被剔掉只取决于「空会话 / 目录还在」这两条，不靠精确匹配兜底。
  const s = await setup({
    sessions: [
      row('ok-1', { lastActive: 300 }),
      row('busy-1', { running: true, lastActive: 200 }),
      row('empty-1', { title: '', userTurns: 0, lastActive: 100 }),
      row('gone-1', { cwd: GONE, lastActive: 400 }),
    ],
  })
  try {
    const hist = (cwd: string) =>
      s.capabilities.call<{ sessionId: string }[]>(
        'state.session.history',
        { cwd, executor: 'claude', limit: 8 },
        { caller: 'test' },
      )
    // 空会话剔掉；在跑的交由插件层筛，能力照旧返回（#resume 的文案要数「有几个在跑」）
    assert.deepEqual((await hist(WS)).map((x) => x.sessionId), ['ok-1', 'busy-1'])
    // 目录已删的不能列：选中也开不起来，只会白点一次
    assert.deepEqual((await hist(GONE)).map((x) => x.sessionId), [])
  } finally {
    await s.asm.stop()
    s.store.close()
  }
})

test('开窗向导第三步：没有可接续会话就直接新开，不发问句卡', async () => {
  const s = await setup({ sessions: [row('busy-1', { running: true })] })
  try {
    appendAction(s, PICK)
    await s.eventLog.tick()
    const opens = s.pending().filter((a) => a.kind === 'open_session')
    assert.equal(opens.length, 1, '没有候选时不该把用户卡在问句卡上')
    assert.equal(s.cards.length, 0)
  } finally {
    await s.asm.stop()
    s.store.close()
  }
})

test('开窗向导第三步：dsh 没有恢复入口，选完工作区直接新开（headless）', async () => {
  const s = await setup({ sessions: [row('old-1')] })
  try {
    appendAction(s, { ...PICK, exec: 'dsh' })
    await s.eventLog.tick()
    const opens = s.pending().filter((a) => a.kind === 'open_session')
    assert.equal(opens.length, 1)
    assert.equal(opens[0]?.mode, 'headless')
    assert.equal(s.cards.length, 0, 'dsh 不给点不通的「接续」按钮')
  } finally {
    await s.asm.stop()
    s.store.close()
  }
})

test('开窗向导第三步：列历史会话失败时退化成直接新开，不把用户卡住', async () => {
  const s = await setup({ historyThrows: true })
  try {
    appendAction(s, PICK)
    await s.eventLog.tick()
    const opens = s.pending().filter((a) => a.kind === 'open_session')
    assert.equal(opens.length, 1, '执行器列不出来也要能开窗，不能一张卡都不给')
    assert.equal(s.cards.length, 0)
  } finally {
    await s.asm.stop()
    s.store.close()
  }
})

test('接续回调（新话题）：开窗动作带 resumeSessionId 与来源，不是 session.start', async () => {
  const s = await setup()
  try {
    appendAction(s, { k: 'resume', sid: 'old-1', cwd: WS, exec: 'claude', rebind: '', thread: 'th_1', root: 'om_root', chat: 'oc_ctrl', src: 'source-feishu-im' })
    await s.eventLog.tick()
    const acts = s.pending()
    const opens = acts.filter((a) => a.kind === 'open_session')
    assert.equal(opens.length, 1, '新话题接续要开一个真窗口')
    assert.equal(opens[0]?.work?.['resumeSessionId'], 'old-1')
    assert.equal(opens[0]?.work?.['workspace'], WS)
    const origin = opens[0]?.work?.['origin'] as { rootMessageId?: string; source?: string } | undefined
    assert.equal(origin?.rootMessageId, 'om_root', '结果要回到发起的那棵话题')
    assert.equal(origin?.source, 'source-feishu-im')
    assert.equal(acts.filter((a) => a.kind === 'start_session').length, 0, '不该走后台起会话那条路')
    assert.equal(opens[0]?.mode, 'terminal')
  } finally {
    await s.asm.stop()
    s.store.close()
  }
})

test('换会话回调（已绑话题）：仍走 session.start 并把话题改绑', async () => {
  const s = await setup()
  try {
    appendAction(s, { k: 'resume', sid: 'old-1', cwd: WS, exec: 'claude', rebind: 'sess-1', thread: 'th_1', root: 'om_root', chat: 'oc_ctrl' })
    await s.eventLog.tick()
    const starts = s.pending().filter((a) => a.kind === 'start_session')
    assert.equal(starts.length, 1)
    const origin = starts[0]?.work?.['origin'] as { rebindSessionId?: string } | undefined
    assert.equal(origin?.rebindSessionId, 'sess-1')
    assert.equal(s.pending().filter((a) => a.kind === 'open_session').length, 0)
  } finally {
    await s.asm.stop()
    s.store.close()
  }
})
