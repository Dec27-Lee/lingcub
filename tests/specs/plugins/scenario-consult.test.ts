import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as consult from '../../../src/plugins/scenario-consult/index.ts'
import type { Event } from '../../../src/domain/types.ts'

type Call = { kind: 'call' | 'submit'; name: string; input: unknown; opKey?: string }

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

async function waitFor(cond: () => boolean, ms = 3000): Promise<void> {
  const start = Date.now()
  while (!cond()) {
    if (Date.now() - start > ms) throw new Error('等待超时')
    await sleep(5)
  }
}

function event(over: Partial<Event> = {}): Event {
  return {
    id: 'ev1',
    source: 'source-feishu-im',
    externalId: 'om_evt',
    receivedAt: '2026-11-13T04:00:00Z',
    occurredAt: '2026-11-13T04:00:00Z',
    actor: { id: 'ou_yue', name: '跃' },
    channel: { kind: 'dm', id: 'oc_p2p' },
    text: '上周的周报都写了什么？',
    raw: {},
    ...over,
  }
}

/** 分发事件载荷：intent 不给 = 场景拿不到 route（分布层没判意图）。 */
function decided(e: Event, intent?: string): unknown {
  return {
    event: e,
    analysis: { eventId: e.id, summary: '问周报', status: 'ok', contextCount: 0, at: e.occurredAt },
    decision: { targets: [] },
    ...(intent ? { route: { intent, confidence: 0.8, source: 'model' } } : {}),
  }
}

/** 同一能力被调多次时按顺序给文本，用完一直重复最后一条。 */
function scripted(...texts: string[]): () => { text: string } {
  let i = 0
  return () => ({ text: texts[Math.min(i++, texts.length - 1)] ?? '' })
}

/** 能力桩：上下文两个能力有默认空结果，其它能力必须由用例显式给，未桩就抛（暴露误调）。 */
function caps(over: Record<string, (input: unknown) => unknown> = {}) {
  const base: Record<string, (input: unknown) => unknown> = {
    'state.history.fetch': () => ({ items: [], complete: false, via: 'event-store' }),
    'state.analysis.recent': () => ({ items: [] }),
  }
  return async (name: string, input: unknown): Promise<unknown> => {
    const fn = over[name] ?? base[name]
    if (!fn) throw new Error(`未桩能力：${name}`)
    return await fn(input)
  }
}

function mount(
  opts: {
    config?: Record<string, unknown>
    missing?: string[]
    call?: (name: string, input: unknown) => Promise<unknown>
  } = {},
) {
  const calls: Call[] = []
  const emitted: { kind: string; payload: unknown }[] = []
  const missing = new Set(opts.missing ?? [])
  let handler: ((e: { payload: unknown }) => unknown) | null = null
  consult.setup({
    // 默认关掉资源清单：多数用例的桩里没有 chat-list，开着会多打两次 query.run 干扰计数。
    // 专门测资源清单的用例显式打开。
    config: consult.manifest.config.parse({ contextTools: [], ...(opts.config ?? {}) }),
    has: (name: string) => !missing.has(name),
    on: (_kind: string, fn: never) => {
      handler = fn
    },
    call: async (name: string, input: unknown) => {
      calls.push({ kind: 'call', name, input })
      if (!opts.call) throw new Error(`未桩能力：${name}`)
      return await opts.call(name, input)
    },
    submit: async (name: string, input: unknown, opKey: string) => {
      calls.push({ kind: 'submit', name, input, opKey })
      return { receiptId: calls.length, duplicate: false, status: 'submitted' as const }
    },
    emit: (kind: string, payload: unknown) => {
      emitted.push({ kind, payload })
    },
    log: () => {},
  } as never)
  assert.ok(handler, '没有注册 distribution.decided')
  const replies = (): string[] =>
    calls
      .filter((c) => c.kind === 'submit' && c.name === 'notify.reply')
      .map((c) => String((c.input as { text: string }).text))
  return { calls, emitted, fire: (payload: unknown) => void handler?.({ payload }), replies }
}

test('资源清单：先把会话列表塞进检索计划提示词，模型不用自己编 ID', async () => {
  const tasks: string[] = []
  const queried: string[] = []
  const m = mount({
    // 打开资源清单（默认在 mount 里关掉了）
    config: { contextTools: ['dingtalk.chat-list'] },
    call: caps({
      // 资源清单要按工具的必填参数填参：先给一张工具表
      'query.list': () => [
        { name: 'dingtalk.chat-list', params: [] },
        { name: 'dingtalk.chat-history', params: ['openConversationId', 'limit'] },
      ],
      'query.run': (input) => {
        const { tool } = input as { tool: string }
        queried.push(tool)
        if (tool === 'dingtalk.chat-list') {
          return { code: 0, stdout: '{"chats":[{"name":"中台组","openConversationId":"cidkgE/hW5lGv=="}]}' }
        }
        return { code: 0, stdout: '群历史：扫码异常' }
      },
      'ai.ask': (input) => {
        const task = String((input as { task: string }).task)
        tasks.push(task)
        if (tasks.length === 1) {
          return {
            text: JSON.stringify({
              queries: [
                {
                  tool: 'dingtalk.chat-history',
                  params: { openConversationId: 'cidkgE/hW5lGv==', limit: '20' },
                  why: '看中台组',
                },
              ],
            }),
          }
        }
        return { text: '答复：扫码异常在中台组说过' }
      },
    }),
  })
  m.fire(decided(event(), 'consult'))
  await waitFor(() => m.replies().length === 1)

  // 检索计划提示词里必须出现真实 ID，模型才有东西可复制
  assert.match(tasks[0] ?? '', /可用的真实 ID/)
  assert.match(tasks[0] ?? '', /cidkgE\/hW5lGv==/)
  // 清单先取，再按计划检索
  assert.deepEqual(queried, ['dingtalk.chat-list', 'dingtalk.chat-history'])
  assert.equal(m.replies()[0], '答复：扫码异常在中台组说过')
})

test('资源清单：工具需要具体 ID 参数时跳过并降级，不瞎填也不影响回答', async () => {
  const queried: string[] = []
  const tasks: string[] = []
  const m = mount({
    config: { contextTools: ['dingtalk.chat-history'] }, // 它要 openConversationId，代码不该自己编
    call: caps({
      'query.list': () => [{ name: 'dingtalk.chat-history', params: ['openConversationId', 'limit'] }],
      'query.run': (input) => {
        queried.push((input as { tool: string }).tool)
        return { code: 0, stdout: '不该跑到这里' }
      },
      'ai.ask': (input) => {
        tasks.push(String((input as { task: string }).task))
        return { text: tasks.length === 1 ? JSON.stringify({ queries: [] }) : '答复：手头没查到，先说结论' }
      },
    }),
  })
  m.fire(decided(event(), 'consult'))
  await waitFor(() => m.replies().length === 1)

  assert.deepEqual(queried, [], '不知道 openConversationId 就不该调这条工具')
  assert.doesNotMatch(tasks[0] ?? '', /可用的真实 ID/, '没取到清单就不要在提示词里假装有')
  assert.equal(m.replies()[0], '答复：手头没查到，先说结论')
})

test('闲聊（none）也回一句：不发起检索，只让模型说一句短话', async () => {
  const asks: string[] = []
  const m = mount({
    call: caps({
      'ai.ask': (input) => {
        asks.push(String((input as { task: string }).task))
        return { text: '在呢，有事说。' }
      },
    }),
  })
  m.fire(decided({ ...event(), text: '哈喽' }, 'none'))
  await waitFor(() => m.replies().length === 1)
  assert.equal(m.replies()[0], '在呢，有事说。')
  assert.equal(asks.length, 1, '闲聊只该一次模型调用（不该出检索计划）')
  assert.match(asks[0] ?? '', /不需要查资料/, '应该走闲聊提示词')
  assert.equal(m.calls.filter((c) => c.name === 'query.run').length, 0, '闲聊不许检索')
})

test('replyToNone=false：闲聊完全不打扰', async () => {
  const m = mount({ config: { replyToNone: false }, call: caps() })
  m.fire(decided(event(), 'none'))
  await sleep(30)
  assert.deepEqual(m.calls, [], '关掉之后闲聊不该取上下文、不该回消息')
})

test('只在 consult 与 none 触发：建窗、代发、没判出意图的一概不动', async () => {
  const m = mount({ call: caps() })
  m.fire(decided(event(), 'create-window'))
  m.fire(decided(event(), 'relay'))
  m.fire(decided(event()))
  await sleep(30)
  assert.deepEqual(m.calls, [], '不归这个出口的意图不该取上下文、不该回消息')
})

test('检索计划不是合法 JSON 时降级：跳过检索直接回答，不把错误抛给用户', async () => {
  const asks: unknown[] = []
  const m = mount({
    call: caps({
      'ai.ask': (input) => {
        asks.push(input)
        return { text: asks.length === 1 ? '这个我先不查了，直接答' : '答复：周报在文档里' }
      },
    }),
  })
  m.fire(decided(event(), 'consult'))
  await waitFor(() => m.replies().length === 1)
  assert.equal(m.calls.filter((c) => c.name === 'query.run').length, 0, '解析失败不该发起检索')
  assert.equal(asks.length, 2, '降级后仍要出答复')
  assert.equal(m.replies()[0], '答复：周报在文档里')
})

test('某条检索失败仍出答复：「工具不可用」写进资料，不打断其它条', async () => {
  const asks: string[] = []
  const queried: { tool: string; params: unknown }[] = []
  const m = mount({
    call: caps({
      'ai.ask': (input) => {
        const task = String((input as { task: string }).task)
        asks.push(task)
        if (asks.length === 1) {
          return {
            text: JSON.stringify({
              queries: [
                { tool: 'lark.im.history', params: { chat: 'oc_p2p', limit: 20 }, why: '看上下文' },
                { tool: 'lark.doc.get', params: { doc: 'd1', nested: { a: 1 } }, why: '看文档' },
                { tool: 'nope.tool', params: {}, why: '猜的' },
              ],
            }),
          }
        }
        return { text: '答复：上周周报写了三件事' }
      },
      'query.run': (input) => {
        const tool = String((input as { tool: string }).tool)
        queried.push({ tool, params: (input as { params: unknown }).params })
        if (tool === 'lark.im.history') return { code: 1, stdout: '', stderr: 'user token 过期' }
        if (tool === 'nope.tool') return { code: -1, stdout: '', stderr: '', error: '未知工具：nope.tool' }
        return { code: 0, stdout: '文档正文ABC', stderr: '' }
      },
    }),
  })
  m.fire(decided(event(), 'consult'))
  await waitFor(() => m.replies().length === 1)
  assert.deepEqual(
    queried.map((q) => q.tool),
    ['lark.im.history', 'lark.doc.get', 'nope.tool'],
    '一条失败不影响后面的条目',
  )
  // query.run 的 params 只收字符串：数字转字符串，嵌套对象丢掉
  assert.deepEqual(queried[0]!.params, { chat: 'oc_p2p', limit: '20' })
  assert.deepEqual(queried[1]!.params, { doc: 'd1' })
  assert.match(asks[1]!, /工具不可用（code=1）：user token 过期/)
  assert.match(asks[1]!, /工具不可用（code=-1）：未知工具：nope\.tool/)
  assert.match(asks[1]!, /文档正文ABC/)
  assert.equal(m.replies()[0], '答复：上周周报写了三件事')
})

test('检索计划最多 maxQueries 条：多给的一律不跑', async () => {
  const queried: string[] = []
  const m = mount({
    call: caps({
      'ai.ask': scripted(
        JSON.stringify({
          queries: ['q1', 'q2', 'q3', 'q4'].map((q) => ({ tool: `tool.${q}`, params: {}, why: q })),
        }),
        '答复正文',
      ),
      'query.run': (input) => {
        queried.push(String((input as { tool: string }).tool))
        return { code: 0, stdout: 'ok', stderr: '' }
      },
    }),
  })
  m.fire(decided(event(), 'consult'))
  await waitFor(() => m.replies().length === 1)
  assert.deepEqual(queried, ['tool.q1', 'tool.q2', 'tool.q3'])
})

test('检索工具清单：没配 tools 时从 query.list 现取，配了就不再问', async () => {
  const asks: string[] = []
  const fromList = mount({
    call: caps({
      'query.list': () => [
        { name: 'feishu.chat-history', description: '读某个会话的历史消息', params: ['chatId'], verified: true },
        { name: 'dingtalk.doc-search', description: '搜钉钉文档', params: ['query'], verified: true },
      ],
      'ai.ask': (input) => {
        asks.push(String((input as { task: string }).task))
        return { text: asks.length === 1 ? '{"queries":[]}' : '答案' }
      },
    }),
  })
  fromList.fire(decided(event(), 'consult'))
  await waitFor(() => fromList.replies().length === 1)
  assert.match(asks[0]!, /feishu\.chat-history — 读某个会话的历史消息（必填：chatId）/)
  assert.match(asks[0]!, /dingtalk\.doc-search/)

  const fromConfig = mount({
    config: { tools: ['feishu.chat-history'] },
    call: caps({
      'query.list': () => {
        throw new Error('配了 tools 就不该问 query.list')
      },
      'ai.ask': scripted('{"queries":[]}', '答案'),
    }),
  })
  fromConfig.fire(decided(event(), 'consult'))
  await waitFor(() => fromConfig.replies().length === 1)
  assert.equal(fromConfig.calls.filter((c) => c.name === 'query.list').length, 0)
})


test('答复回私聊：chatId 取事件会话，messageId 取根消息、没有则取消息 id', async () => {
  const first = mount({ call: caps({ 'ai.ask': scripted('{"queries":[]}', '答案正文') }) })
  first.fire(decided(event(), 'consult'))
  await waitFor(() => first.replies().length === 1)
  const sent = first.calls.find((c) => c.kind === 'submit' && c.name === 'notify.reply')?.input
  assert.deepEqual(sent, {
    // 私聊：带 messageId（引用你那条消息让人看得出回的是哪句），但 inThread:false 不建话题
    target: { channel: 'feishu', chatId: 'oc_p2p', messageId: 'om_evt', inThread: false },
    text: '答案正文',
  })

  const second = mount({ call: caps({ 'ai.ask': scripted('{"queries":[]}', '答案正文') }) })
  second.fire(decided(event({ rootId: 'om_root' }), 'consult'))
  await waitFor(() => second.replies().length === 1)
  const reply = second.calls.find((c) => c.kind === 'submit' && c.name === 'notify.reply')?.input as {
    target: { messageId: string }
  }
  assert.equal(reply.target.messageId, 'om_root', '话题内消息回到根消息')
})

test('超长截断：截到上限并写明超出多少字，未超长原样返回', async () => {
  const long = 'x'.repeat(2000)
  const m = mount({ call: caps({ 'ai.ask': scripted('{"queries":[]}', long) }) })
  m.fire(decided(event(), 'consult'))
  await waitFor(() => m.replies().length === 1)
  assert.equal(m.replies()[0], `${'x'.repeat(1500)}\n\n（超出 500 字，回『全文』看完整内容）`)

  assert.equal(consult.clipAnswer('x'.repeat(1500), 1500), 'x'.repeat(1500), '刚好到上限不截也不加尾注')
  assert.equal(consult.clipAnswer('x'.repeat(1501), 1500), `${'x'.repeat(1500)}\n\n（超出 1 字，回『全文』看完整内容）`)
})

test('上下文能力缺失或报错都继续回答，只在提示词里记「没读到」', async () => {
  const asks: string[] = []
  const m = mount({
    missing: ['state.history.fetch'],
    call: caps({
      'state.analysis.recent': () => {
        throw new Error('db 锁住了')
      },
      'ai.ask': (input) => {
        asks.push(String((input as { task: string }).task))
        return { text: asks.length === 1 ? '{"queries":[]}' : '答案正文' }
      },
    }),
  })
  m.fire(decided(event(), 'consult'))
  await waitFor(() => m.replies().length === 1)
  assert.equal(m.replies()[0], '答案正文', '少读一段上下文不能变成失败')
  assert.match(asks[1]!, /state\.history\.fetch）未注册/)
  assert.match(asks[1]!, /历史分析读取失败：db 锁住了/)
})

test('AI 能力缺失时回一句明确的失败原因，不静默', async () => {
  const m = mount({ missing: ['ai.ask'] })
  m.fire(decided(event(), 'consult'))
  await waitFor(() => m.replies().length === 1)
  assert.match(m.replies()[0]!, /^咨询失败：/)
  assert.match(m.replies()[0]!, /ai\.ask/)
})

test('并发闸：同一时刻只跑 1 条，排队 3 条，再多的丢弃并回「前面还有 X 条在查」', async () => {
  let release = (): void => {}
  const gate = new Promise<void>((r) => {
    release = r
  })
  let concurrent = 0
  let maxConcurrent = 0
  const m = mount({
    call: caps({
      'ai.ask': async () => {
        concurrent++
        maxConcurrent = Math.max(maxConcurrent, concurrent)
        await gate
        concurrent--
        return { text: '{"queries":[]}' }
      },
    }),
  })

  for (let i = 0; i < 5; i++) m.fire(decided(event({ id: `ev${i}`, externalId: `om_${i}` }), 'consult'))
  await waitFor(() => m.replies().length >= 4)
  const notices = m.replies().filter((t) => t.includes('条在查')).sort()
  assert.deepEqual(notices, [
    '前面还有 1 条在查，查完就回你。',
    '前面还有 2 条在查，查完就回你。',
    '前面还有 3 条在查，查完就回你。',
    '前面还有 4 条在查，这条先不排了，过会儿再发。',
  ])

  release()
  await waitFor(() => m.replies().filter((t) => !t.includes('条在查')).length === 4)
  assert.equal(maxConcurrent, 1, '咨询必须串行，不能同时跑两条')
  assert.equal(m.replies().filter((t) => !t.includes('条在查')).length, 4, '排队的 3 条最终都要出答复')
  assert.equal(m.replies().length, 8, '被丢弃的那条只回一句排队满，不再答复')
})
test('多轮上下文：把「上一轮他说了什么、我答了什么」放进提示词', async () => {
  const tasks: string[] = []
  const m = mount({
    call: caps({
      'event.query': () => [
        {
          seq: 1,
          payload: { chatId: 'oc_p2p', question: '我不想干这个活', answer: '那我帮你说清楚，别硬扛', at: '2026-11-13T05:00:00Z' },
        },
        {
          seq: 2,
          payload: { chatId: 'oc_other', question: '别的会话', answer: '不该混进来', at: '2026-11-13T05:01:00Z' },
        },
      ],
      'ai.ask': (input) => {
        tasks.push(String((input as { task: string }).task))
        return { text: '你前面确实说过要帮我说清楚。' }
      },
    }),
  })
  m.fire(decided({ ...event(), text: '你前面不是还劝我让我去做这个活' }, 'none'))
  await waitFor(() => m.replies().length === 1)

  assert.match(tasks[0] ?? '', /你之前和他说过的话/, '要有「我说过什么」这一段')
  assert.match(tasks[0] ?? '', /那我帮你说清楚，别硬扛/, '上一轮的回答要进提示词')
  assert.doesNotMatch(tasks[0] ?? '', /不该混进来/, '别的会话的问答不许混进来')
  // 这一轮的问答也要写回事件史，否则下一轮又「失忆」
  const turn = m.emitted.find((e) => e.kind === 'consult.turn')
  assert.ok(turn, '应该把本轮问答写回事件史')
  assert.equal((turn?.payload as { chatId?: string }).chatId, 'oc_p2p')
  assert.match(String((turn?.payload as { answer?: string }).answer), /你前面确实说过/)
})
