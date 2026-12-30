/**
 * 控制台场景：飞书话题里的窗口控制。
 *
 * 两条路：
 *   1. 已绑定话题：命令（#status/#stop/…）与提问作答；正文由 session-post 投给窗口。
 *   2. 未绑定消息（开窗向导）：选执行器 → 选工作区 → session.open。
 *      状态全部跟着卡片按钮的 value 走，不额外落表，重启也不丢。
 */

import { basename } from 'node:path'
import {
  renderExecutorCard,
  renderResumeCard,
  renderSessionChoiceCard,
  renderWorkspaceCard,
} from '../../plugin-kit/feishu-cards.ts'
import { z } from 'zod'
import type { CardAction } from '../../domain/card-action.ts'
import type { ManifestV2, PluginContextV2 } from '../../domain/plugin-v2.ts'
import type { Event, Session } from '../../domain/types.ts'

/** `state.session.history` 的一行：只取向导要用的字段。 */
interface HistoryItem {
  executor: 'claude' | 'dsh'
  sessionId: string
  cwd: string
  title: string
  running: boolean
}

export const manifest: ManifestV2 = {
  v: 2,
  id: 'scenario-console',
  roles: ['scenario'],
  wants: [
    'state.session.route',
    'state.session.get',
    'state.session.history',
    'state.session.live',
    'state.workspace.get',
    'state.question.get',
    'notify.reply',
    'notify.card.send',
    'notify.card.pin',
    'workspace.list',
    'workspace.trust',
    'session.open',
    'session.start',
    'session.attach',
    'session.stop',
    'session.close',
    'session.answer',
  ],
  on: [
    'message.received',
    'distribution.decided',
    'session.ask.requested',
    'session.permission.requested',
    'card.action',
  ],
  owns: ['status', 'stop', 'new'],
  config: z
    .object({
      /**
       * 只处理这些来源的消息：控制台发卡/回话固定走飞书频道（chatId、messageId 都是飞书的），
       * 用钉钉的 id 发过去必被拒、在发件箱里积成死信。填真实 source id，不是渠道名。
       */
      sources: z
        .array(z.string())
        .default(['source-feishu-im', 'source-feishu-card', 'source-feishu-card-v2']),
      commands: z.array(z.string()).default(['#status', '#状态']),
      stopCommands: z.array(z.string()).default(['#stop', '#停']),
      newCommands: z.array(z.string()).default(['#new', '#新窗口']),
      helpCommands: z.array(z.string()).default(['#help', '#帮助']),
      resumeCommands: z.array(z.string()).default(['#resume', '#恢复']),
      attachCommands: z.array(z.string()).default(['#接入', '#attach']),
      pinCommands: z.array(z.string()).default(['#pin']),
      unpinCommands: z.array(z.string()).default(['#unpin']),
      resumeMax: z.number().int().positive().max(8).default(8),
      /** 未绑定的普通消息是否当「开一个窗口」的请求（控制台群用） */
      openOnMessage: z.boolean().default(false),
      /**
       * 什么时候弹开窗卡：
       * - `intent`（默认）：只由路由层判出 `create-window` 时才弹，消息先过意图判定；
       * - `any`：任何未绑定的普通消息都弹（旧行为，留作回滚）。
       * 必须收窄：否则私聊里说一句「帮我查下」也会被当成建窗。
       */
      openOn: z.enum(['intent', 'any']).default('intent'),
      /**
       * 选完工作区后是否先问「新开会话 / 接续已有会话」。
       * 只有 claude 且有可接续的会话时才会问：dsh 没有恢复入口，问了也只有一条能走。
       */
      askSessionOnOpen: z.boolean().default(true),
      /** 工作区候选最多列几个 */
      workspaceMax: z.number().int().positive().max(20).default(20),
      helpText: z.string().default(
        [
          '可用命令（在窗口话题里发）：',
          '#stop 停止这个窗口',
          '#resume 把这个窗口恢复成进行中（底层会话还在才有用）',
          '#new 关掉当前窗口，下一条消息会开一个新窗口',
          '#新窗 另起一棵新话题再开一个窗口（本话题保持不动）',
          '#pin / #unpin 置顶或取消置顶状态卡',
          '#status 看这个窗口的状态',
          '#help 看这份说明',
          '其它内容都会当成话发给窗口。',
        ].join('\n'),
      ),
    })
    .strict(),
}

export function setup(ctx: PluginContextV2): void {
  const cfg = ctx.config as {
    sources: string[]
    commands: string[]
    stopCommands: string[]
    newCommands: string[]
    helpCommands: string[]
    helpText: string
    resumeCommands: string[]
    attachCommands: string[]
    pinCommands: string[]
    unpinCommands: string[]
    resumeMax: number
    openOnMessage: boolean
    openOn: 'intent' | 'any'
    askSessionOnOpen: boolean
    workspaceMax: number
  }

  /**
   * 开窗向导最后一跳：新开与接续共用，避免两处各拼一份 Work。
   * `resumeSessionId` 有值时是「接续历史会话」（claude 侧走 `--resume`）。
   */
  const submitOpen = async (o: {
    actionId: string
    workspace: string
    exec: 'claude' | 'dsh'
    prompt: string
    thread?: string
    root: string
    chat: string
    src: string
    resumeSessionId?: string
  }): Promise<void> => {
    const id = `open-${o.actionId}`
    const resumed = Boolean(o.resumeSessionId)
    // 选了工作区 = 用户信任这个目录：先登记，别让窗口第一次起来卡在「是否信任」确认框
    if (ctx.has('workspace.trust')) {
      const t = await ctx.call<{ trusted: boolean; changed: boolean }>('workspace.trust', {
        root: o.workspace,
        executor: o.exec,
      })
      if (t?.changed) ctx.log('info', `已把这个工作区加进信任目录：${o.workspace}`)
      else if (t && !t.trusted) ctx.log('warn', `信任登记没成功：${o.workspace}（第一次开窗可能要在电脑上点一次确认）`)
    }
    ctx.log(
      'info',
      `开窗向导：${resumed ? `接续 ${o.resumeSessionId}` : '新开'} @ ${o.workspace}（${o.exec}）→ 提交 session.open`,
    )
    await ctx.submit(
      'session.open',
      {
        work: {
          id,
          intentId: id,
          kind: 'session',
          via: 'event',
          project: basename(o.workspace),
          executor: o.exec,
          workspace: o.workspace,
          prompt: resumed ? '（已恢复历史会话，等你的下一条指令）' : o.prompt || '（新窗口，等你的第一条指令）',
          ...(o.resumeSessionId ? { resumeSessionId: o.resumeSessionId } : {}),
          status: 'queued',
          origin: {
            chatId: o.chat,
            // 带上来源，session-result 才知道「结果回哪个渠道」
            source: o.src,
            title: resumed ? `恢复 ${basename(o.workspace)}` : o.prompt || basename(o.workspace),
            threadId: o.thread,
            rootMessageId: o.root || undefined,
          },
        },
        // dsh 没有「预设 session id 开终端」的入口，只能后台会话
        mode: o.exec === 'claude' ? 'terminal' : 'headless',
      },
      `open-submit:${o.actionId}`,
    )
  }

  /** 列历史会话：执行器坏了也不能把向导卡死——退化成「没有候选」，直接新开。 */
  const listHistory = async (ws: string, exec: 'claude' | 'dsh'): Promise<HistoryItem[]> => {
    if (!ctx.has('state.session.history')) return []
    try {
      return await ctx.call<HistoryItem[]>('state.session.history', {
        cwd: ws,
        executor: exec,
        limit: cfg.resumeMax,
      })
    } catch (err) {
      ctx.log('warn', `列历史会话失败：${err instanceof Error ? err.message : String(err)}`)
      return []
    }
  }

  ctx.on('message.received', async (e) => {
    const event = e.payload as Event
    // 所有分支（开窗向导与各条命令）都只认飞书来源：发送侧只有飞书频道，
    // 把钉钉的 chatId/messageId 当飞书 id 用会被平台拒掉。
    if (!cfg.sources.includes(event.source)) {
      ctx.log('info', `非飞书来源（${event.source}），控制台不处理：${event.id}`)
      return
    }
    const text = event.text.trim()
    const isStatus = cfg.commands.includes(text)
    const isStop = cfg.stopCommands.includes(text)
    const isNew = cfg.newCommands.includes(text)
    const isHelp = cfg.helpCommands.includes(text)
    const isResume = cfg.resumeCommands.includes(text)
    const isAttach = cfg.attachCommands.includes(text)
    const isPin = cfg.pinCommands.includes(text)
    const isUnpin = cfg.unpinCommands.includes(text)
    if (!isStatus && !isStop && !isNew && !isHelp && !isResume && !isAttach && !isPin && !isUnpin) {
      // 开窗向导第一步：未绑定的普通消息 = 「在这开个窗口」，正文当话题名。
      if (!cfg.openOnMessage || !ctx.has('state.session.route') || !ctx.has('notify.card.send')) return
      // 收窄后这里不再弹卡：等路由层判出 create-window，由下面的 distribution.decided 触发。
      if (cfg.openOn === 'intent') return
      const bound = await ctx.call<Session | null>('state.session.route', {
        chatId: event.channel.id,
        threadId: event.threadId,
        rootId: event.rootId,
      })
      if (bound) return // 已绑话题的正文交给 session-post，不在这里抢
      const title = text.replace(/\s+/g, ' ').slice(0, 40) || '新窗口'
      ctx.log('info', `开窗向导：未绑定消息 ${event.id} → 发执行器卡（话题名「${title}」）`)
      await ctx.submit(
        'notify.card.send',
        {
          chatId: event.channel.id,
          // 私聊里不带 replyTo：带了飞书就把卡挂成话题；群/话题里保持引用根消息
          replyTo: event.rootId ?? event.externalId,
          ...(event.channel.kind === 'dm' ? { inThread: false } : {}),
          card: renderExecutorCard({
            chatId: event.channel.id,
            title,
            threadId: event.threadId,
            rootMessageId: event.rootId ?? event.externalId,
            source: event.source,
          }),
        },
        `open-exec:${event.id}`,
      )
      return
    }
    if (isAttach) {
      if (!ctx.has('state.session.live') || !ctx.has('notify.card.send') || !ctx.has('notify.reply')) {
        ctx.log('warn', '缺少 attach 所需能力，跳过')
        return
      }
      const live = await ctx.call<
        {
          executor: 'claude' | 'dsh'
          sessionId: string
          cwd: string
          title: string
          running: boolean
          status?: 'busy' | 'idle'
        }[]
      >('state.session.live', {})
      const pickable = live.filter((x) => x.running)
      if (!pickable.length) {
        await ctx.submit(
          'notify.reply',
          {
            target: { channel: 'feishu', chatId: event.channel.id, messageId: event.rootId ?? event.externalId },
            text: '现在没有正在跑的窗口可以接入。',
          },
          `attach-empty:${event.id}`,
        )
        return
      }
      const card = renderResumeCard({
        chatId: event.channel.id,
        threadId: event.threadId,
        rootMessageId: event.rootId ?? event.externalId,
        attach: true,
        items: pickable.slice(0, cfg.resumeMax).map((x) => ({
          label:
            `${(x.title || '（无标题）').slice(0, 24)} · ${x.executor}` +
            (x.status ? ` · ${x.status === 'busy' ? '在跑' : '空闲'}` : ''),
          sessionId: x.sessionId,
          cwd: x.cwd,
          executor: x.executor,
        })),
      })
      await ctx.submit(
        'notify.card.send',
        // 私聊里不带 replyTo：带了飞书就把卡挂成话题；群/话题里保持引用根消息
        { chatId: event.channel.id, replyTo: event.rootId ?? event.externalId,
          ...(event.channel.kind === 'dm' ? { inThread: false } : {}), card },
        `attach-pick:${event.id}`,
      )
      return
    }
    if (!ctx.has('state.session.route')) {
      ctx.log('warn', '缺少 state.session.route，跳过控制台命令')
      return
    }
    const session = await ctx.call<Session | null>('state.session.route', {
      chatId: event.channel.id,
      threadId: event.threadId,
    })
    // 与旧 Pipeline 一致：没绑定就不回（不猜、不刷屏）。
    if (!session) return
    if (isPin || isUnpin) {
      if (!ctx.has('notify.card.pin')) return
      await ctx.submit(
        'notify.card.pin',
        { sessionId: session.id, pin: isPin },
        `pin:${event.id}`,
      )
      return
    }
    if (isStop) {
      if (!ctx.has('session.stop')) {
        ctx.log('warn', '缺少 session.stop，跳过 #stop')
        return
      }
      await ctx.submit('session.stop', { sessionId: session.id }, `stop:${event.id}`)
      return
    }
    if (isNew) {
      if (!ctx.has('session.close') || !ctx.has('notify.reply')) {
        ctx.log('warn', '缺少 session.close / notify.reply，跳过 #new')
        return
      }
      await ctx.submit('session.close', { sessionId: session.id }, `close:${event.id}`)
      await ctx.submit(
        'notify.reply',
        {
          target: { channel: 'feishu', chatId: session.chatId, messageId: session.rootMessageId },
          text: '这个窗口已关闭。直接发一条新任务，就会开一个新窗口。',
        },
        `new-reply:${event.id}`,
      )
      return
    }
    if (isHelp) {
      if (!ctx.has('notify.reply')) return
      await ctx.submit(
        'notify.reply',
        {
          target: { channel: 'feishu', chatId: session.chatId, messageId: session.rootMessageId },
          text: cfg.helpText,
        },
        `help:${event.id}`,
      )
      return
    }
    if (isResume) {
      if (
        !ctx.has('state.workspace.get') ||
        !ctx.has('state.session.history') ||
        !ctx.has('notify.card.send') ||
        !ctx.has('notify.reply')
      ) {
        ctx.log('warn', '缺少 resume 所需能力，跳过')
        return
      }
      const ws = await ctx.call<{ root: string } | null>('state.workspace.get', { id: session.workspace })
      const say = async (text: string): Promise<void> => {
        await ctx.submit(
          'notify.reply',
          { target: { channel: 'feishu', chatId: session.chatId, messageId: session.rootMessageId }, text },
          `resume-reply:${event.id}`,
        )
      }
      if (!ws) return say('找不到这个窗口对应的工作区，无法列历史会话。')
      const all = await ctx.call<
        { executor: 'claude' | 'dsh'; sessionId: string; cwd: string; title: string; running: boolean }[]
      >('state.session.history', { cwd: ws.root, limit: cfg.resumeMax })
      const pickable = all.filter((x) => !x.running && x.sessionId !== session.sessionId)
      if (!pickable.length) return say('没有可恢复的历史会话。')
      const card = renderResumeCard({
        chatId: session.chatId,
        threadId: event.threadId,
        rootMessageId: session.rootMessageId,
        rebindSessionId: session.id,
        items: pickable.map((x) => ({
          label: `${(x.title || '（无标题）').slice(0, 24)} · ${x.executor}`,
          sessionId: x.sessionId,
          cwd: x.cwd,
          executor: x.executor,
        })),
      })
      await ctx.submit(
        'notify.card.send',
        { chatId: session.chatId, replyTo: session.rootMessageId, card },
        `resume-card:${event.id}`,
      )
      return
    }
    if (!ctx.has('notify.reply')) {
      ctx.log('warn', '缺少 notify.reply，跳过 #status')
      return
    }
    const reply = `窗口：${session.title ?? session.id}\n状态：${session.status}\n工作区：${session.workspace}\n执行器：${session.executor}`
    const r = await ctx.submit(
      'notify.reply',
      {
        target: { channel: 'feishu', chatId: session.chatId, messageId: session.rootMessageId },
        text: reply,
      },
      `status:${event.id}`,
    )
    ctx.log('info', `#status 回执 receipt=${r.receiptId} status=${r.status}`)
  })

  /**
   * 路由层判出 create-window 才弹执行器卡（`openOn='intent'` 时的唯一入口）。
   *
   * 为什么不在这里自己判：判断是公共规则表 + 一次模型的事，控制台只管「建窗怎么走」。
   * 未绑定才弹；已绑定话题的正文由 session-post 直投窗口，不在这里抢。
   */
  ctx.on('distribution.decided', async (e) => {
    if (!cfg.openOnMessage || cfg.openOn !== 'intent') return
    if (!ctx.has('state.session.route') || !ctx.has('notify.card.send')) return
    const p = e.payload as { event?: Event; route?: { intent?: string } }
    const event = p.event
    if (!event || !cfg.sources.includes(event.source)) return
    if (p.route?.intent !== 'create-window') return
    const bound = await ctx.call<Session | null>('state.session.route', {
      chatId: event.channel.id,
      threadId: event.threadId,
      rootId: event.rootId,
    })
    if (bound) return
    const title = event.text.replace(/\s+/g, ' ').slice(0, 40) || '新窗口'
    ctx.log('info', `开窗向导（意图 create-window）：${event.id} → 发执行器卡（话题名「${title}」）`)
    await ctx.submit(
      'notify.card.send',
      {
        chatId: event.channel.id,
        // 私聊里不带 replyTo：带了飞书就把卡挂成话题；群/话题里保持引用根消息
        replyTo: event.rootId ?? event.externalId,
          ...(event.channel.kind === 'dm' ? { inThread: false } : {}),
        card: renderExecutorCard({
          chatId: event.channel.id,
          title,
          threadId: event.threadId,
          rootMessageId: event.rootId ?? event.externalId,
          source: event.source,
        }),
      },
      `open-exec:${event.id}`,
    )
  })

  // 题卡只读回显：事件里只带 questionId，题目正文从能力读，避免事件载荷重复存储。
  ctx.on('session.ask.requested', async (e) => {
    const p = e.payload as { sessionId: string; questionId: string }
    if (!ctx.has('state.question.get') || !ctx.has('state.session.get') || !ctx.has('notify.reply')) return
    const q = await ctx.call<{ questions: { question: string }[] } | null>('state.question.get', { id: p.questionId })
    if (!q) return
    const session = await ctx.call<Session | null>('state.session.get', { sessionId: p.sessionId })
    if (!session) return
    const text = `待回答：\n${q.questions.map((x, i) => `${i + 1}. ${x.question}`).join('\n')}`
    await ctx.submit(
      'notify.reply',
      {
        target: { channel: 'feishu', chatId: session.chatId, messageId: session.rootMessageId },
        text,
      },
      `ask:${p.questionId}`,
    )
  })

  // 授权请求只读回显：工具名与入参原样带上，不在这里做批准/拒绝。
  ctx.on('session.permission.requested', async (e) => {
    const p = e.payload as { sessionId: string; toolName: string; toolInput?: unknown }
    if (!ctx.has('state.session.get') || !ctx.has('notify.reply')) return
    const session = await ctx.call<Session | null>('state.session.get', { sessionId: p.sessionId })
    if (!session) return
    const detail = p.toolInput === undefined ? '' : `\n${JSON.stringify(p.toolInput)}`
    await ctx.submit(
      'notify.reply',
      {
        target: { channel: 'feishu', chatId: session.chatId, messageId: session.rootMessageId },
        text: `待授权：${p.toolName}${detail}`,
      },
      `permission:${session.id}:${p.toolName}`,
    )
  })

  // 选择题卡片：只处理单选、单题；多选/多题仍由旧实现负责。
  ctx.on('card.action', async (e) => {
    const a = e.payload as CardAction
    if (a.action['k'] === 'exec') {
      const exec = a.action['exec'] === 'dsh' ? 'dsh' : 'claude'
      const prompt = typeof a.action['prompt'] === 'string' ? a.action['prompt'] : ''
      const thread = typeof a.action['thread'] === 'string' && a.action['thread'] ? a.action['thread'] : undefined
      const root = typeof a.action['root'] === 'string' ? a.action['root'] : ''
      const chat = typeof a.action['chat'] === 'string' ? a.action['chat'] : a.chatId
      const src = typeof a.action['src'] === 'string' && a.action['src'] ? a.action['src'] : ''
      if (!ctx.has('workspace.list') || !ctx.has('notify.card.send')) {
        ctx.log('warn', '缺少 workspace.list / notify.card.send，无法展开工作区')
        return
      }
      const ws = await ctx.call<{ root: string; label: string }[]>('workspace.list', { executor: exec })
      ctx.log('info', `开窗向导：选执行器 ${exec} → 工作区候选 ${ws.length} 个`)
      if (!ws.length) {
        await ctx.submit(
          'notify.card.send',
          {
            chatId: chat,
            replyTo: root || undefined,
            card: {
              config: { wide_screen_mode: true },
              header: { template: 'orange', title: { tag: 'plain_text', content: '没有可选工作区' } },
              elements: [
                {
                  tag: 'div',
                  text: {
                    tag: 'lark_md',
                    content: `执行器 ${exec} 的 allowRoots 下没有扫到工作区。先在配置里加一个允许根目录（executor_policies.${exec}.allowRoots）。`,
                  },
                },
              ],
            },
          },
          `open-ws-empty:${a.id}`,
        )
        return
      }
      await ctx.submit(
        'notify.card.send',
        {
          chatId: chat,
          replyTo: root || undefined,
          card: renderWorkspaceCard({
            chatId: chat,
            title: prompt || '新窗口',
            executor: exec,
            options: ws,
            threadId: thread,
            rootMessageId: root || undefined,
            max: cfg.workspaceMax,
            source: src,
          }),
        },
        `open-ws:${a.id}`,
      )
      return
    }
    if (a.action['k'] === 'pick' || a.action['k'] === 'fresh') {
      const ws = typeof a.action['workspaceId'] === 'string' ? a.action['workspaceId'] : ''
      const exec = a.action['exec'] === 'dsh' ? 'dsh' : 'claude'
      const prompt = typeof a.action['prompt'] === 'string' ? a.action['prompt'] : ''
      const thread = typeof a.action['thread'] === 'string' && a.action['thread'] ? a.action['thread'] : undefined
      const root = typeof a.action['root'] === 'string' ? a.action['root'] : ''
      const chat = typeof a.action['chat'] === 'string' ? a.action['chat'] : a.chatId
      const src = typeof a.action['src'] === 'string' && a.action['src'] ? a.action['src'] : 'source-feishu-im'
      if (!ws || !chat || !ctx.has('session.open')) return
      // 第三步：选完工作区先问「新开还是接续」。dsh 没有恢复入口
      // （dsh-executor 的 args 里没有 --resume），问了也只有一条路能走，直接新开。
      if (
        a.action['k'] === 'pick' &&
        cfg.askSessionOnOpen &&
        exec === 'claude' &&
        ctx.has('notify.card.send')
      ) {
        const hist = await listHistory(ws, exec)
        const pickable = hist.filter((x) => !x.running)
        if (pickable.length) {
          ctx.log('info', `开窗向导：${ws} 有 ${pickable.length} 个可接续会话 → 问新开还是接续`)
          await ctx.submit(
            'notify.card.send',
            {
              chatId: chat,
              replyTo: root || undefined,
              card: renderSessionChoiceCard({
                chatId: chat,
                title: prompt,
                executor: exec,
                workspace: ws,
                count: pickable.length,
                threadId: thread,
                rootMessageId: root || undefined,
                source: src,
              }),
            },
            `open-choice:${a.id}`,
          )
          return
        }
        ctx.log('info', `开窗向导：${ws} 没有可接续的历史会话，直接新开`)
      }
      await submitOpen({ actionId: a.id, workspace: ws, exec, prompt, thread, root, chat, src })
      return
    }
    if (a.action['k'] === 'hist') {
      const ws = typeof a.action['workspaceId'] === 'string' ? a.action['workspaceId'] : ''
      const exec = a.action['exec'] === 'dsh' ? 'dsh' : 'claude'
      const thread = typeof a.action['thread'] === 'string' && a.action['thread'] ? a.action['thread'] : undefined
      const root = typeof a.action['root'] === 'string' ? a.action['root'] : ''
      const chat = typeof a.action['chat'] === 'string' ? a.action['chat'] : a.chatId
      const src = typeof a.action['src'] === 'string' && a.action['src'] ? a.action['src'] : 'source-feishu-im'
      if (!ws || !chat) return
      if (!ctx.has('notify.card.send')) return
      if (!ctx.has('state.session.history')) {
        ctx.log('warn', '缺少 state.session.history，无法列历史会话')
        return
      }
      const hist = await listHistory(ws, exec)
      // 卡片发出去到用户点之间可能有人把会话开起来了：这里再筛一次，别给点不通的按钮
      const pickable = hist.filter((x) => !x.running)
      if (!pickable.length) {
        if (!ctx.has('notify.reply')) return
        await ctx.submit(
          'notify.reply',
          {
            target: { channel: 'feishu', chatId: chat, messageId: root || a.messageId || '' },
            text: `${ws} 现在没有可接续的历史会话（都过期了，或者全在跑）。重新发一条消息就会新开窗口。`,
          },
          `hist-empty:${a.id}`,
        )
        return
      }
      ctx.log('info', `开窗向导：接续 ${ws} 的 ${pickable.length} 个历史会话 → 发会话卡`)
      await ctx.submit(
        'notify.card.send',
        {
          chatId: chat,
          replyTo: root || undefined,
          card: renderResumeCard({
            chatId: chat,
            threadId: thread,
            rootMessageId: root || undefined,
            source: src,
            items: pickable.map((x) => ({
              label: `${(x.title || '（无标题）').slice(0, 24)} · ${x.executor}`,
              sessionId: x.sessionId,
              cwd: x.cwd,
              executor: x.executor,
            })),
          }),
        },
        `hist-card:${a.id}`,
      )
      return
    }
    if (a.action['k'] === 'attach') {
      if (!ctx.has('session.attach')) return
      const sid = typeof a.action['sid'] === 'string' ? a.action['sid'] : ''
      const cwd = typeof a.action['cwd'] === 'string' ? a.action['cwd'] : ''
      const exec = a.action['exec'] === 'dsh' ? 'dsh' : 'claude'
      const thread = typeof a.action['thread'] === 'string' && a.action['thread'] ? a.action['thread'] : undefined
      const root = typeof a.action['root'] === 'string' ? a.action['root'] : ''
      const chat = typeof a.action['chat'] === 'string' ? a.action['chat'] : a.chatId
      if (!sid || !cwd || !chat) return
      await ctx.submit(
        'session.attach',
        {
          chatId: chat,
          threadId: thread,
          rootMessageId: root || undefined,
          executorSessionId: sid,
          workspace: cwd,
          executor: exec,
        },
        `attach:${a.id}`,
      )
      return
    }
    if (a.action['k'] === 'resume') {
      const sid = typeof a.action['sid'] === 'string' ? a.action['sid'] : ''
      const cwd = typeof a.action['cwd'] === 'string' ? a.action['cwd'] : ''
      const exec = a.action['exec'] === 'dsh' ? 'dsh' : 'claude'
      const rebind = typeof a.action['rebind'] === 'string' ? a.action['rebind'] : ''
      const thread = typeof a.action['thread'] === 'string' && a.action['thread'] ? a.action['thread'] : undefined
      const root = typeof a.action['root'] === 'string' ? a.action['root'] : ''
      const chat = typeof a.action['chat'] === 'string' ? a.action['chat'] : a.chatId
      const src = typeof a.action['src'] === 'string' && a.action['src'] ? a.action['src'] : 'source-feishu-im'
      if (!sid || !cwd) return
      // 没有 rebind = 新话题里的接续（开窗向导第三步选的历史会话）：要真的开一个窗口，
      // 走 session.open 才会落到终端模式，也才会把执行器真实 cwd 记进会话行。
      if (!rebind) {
        if (!ctx.has('session.open')) return
        await submitOpen({
          actionId: a.id,
          workspace: cwd,
          exec,
          prompt: `恢复 ${basename(cwd)}`,
          thread,
          root,
          chat,
          src,
          resumeSessionId: sid,
        })
        return
      }
      // 话题已绑窗口 = 换会话：沿用原会话行改绑，不新增会话
      if (!ctx.has('session.start')) return
      await ctx.submit(
        'session.start',
        {
          work: {
            id: `resume-${a.id}`,
            intentId: `resume-${a.id}`,
            kind: 'session',
            project: basename(cwd),
            executor: exec,
            workspace: cwd,
            prompt: '（已恢复历史会话，等你的下一条指令）',
            resumeSessionId: sid,
            status: 'queued',
            origin: {
              chatId: chat,
              title: `恢复 ${basename(cwd)}`,
              threadId: thread,
              rootMessageId: root,
              rebindSessionId: rebind || undefined,
            },
          },
        },
        `resume-start:${a.id}`,
      )
      return
    }
    if (a.action['k'] !== 'ans') return
    const qid = typeof a.action['qid'] === 'string' ? a.action['qid'] : ''
    const label = typeof a.action['label'] === 'string' ? a.action['label'] : ''
    if (!qid || !label) return
    if (!ctx.has('state.question.get') || !ctx.has('session.answer')) return
    const q = await ctx.call<{ sessionId: string; questions: { question: string; multiSelect?: boolean }[] } | null>(
      'state.question.get',
      { id: qid },
    )
    if (!q || q.questions.length !== 1) return
    const target = q.questions[0]!
    if (target.multiSelect) return
    await ctx.submit(
      'session.answer',
      { sessionId: q.sessionId, questionId: qid, answers: { [target.question]: label } },
      `card-ans:${a.id}`,
    )
  })
}
