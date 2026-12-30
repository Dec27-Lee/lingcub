/**
 * 转达场景（relay）：先回草稿，允许改，明确说「发」才真的发出去。
 *
 * 触发只有一条：`distribution.decided` 且 `route.intent === 'relay'`。
 * 流程：一次模型调用拆出 {channel, name, body} → 查人（0/1/多人）→ 回草稿 → 等命令。
 * 命令词只有四个：发 / 改：<正文> / 换人：<姓名> / 取消（多人时先回序号）。
 *
 * 为什么这么小心：钉钉出站是 `--as user`、飞书是私聊直发，发出去就是本人说的话。
 * 所以闸门只有一条——没有明确「发」不发送；发送前收件人必须是查出来/用户给的 id。
 *
 * 状态落事件史（`relay.draft`），不新增表：草稿每次变更追加一条事件，
 * 进程重启后按 `event.query` 回放最近窗口，内存 Map 只是缓存。
 */

import { z } from 'zod'
import type { ManifestV2, PluginContextV2 } from '../../domain/plugin-v2.ts'
import type { Event } from '../../domain/types.ts'
import { extractJson } from '../../plugin-kit/json.ts'

/** 自己发出的消息（历史轮询）不进命令解析，否则一句正文也可能被当成命令。 */
const DRAFT_KIND = 'relay.draft'
/** 幂等键前缀：`relay-send:<草稿 id>` 同时是 outbox 去重键与钉钉 --idempotency-key。 */
const SEND_OP_PREFIX = 'relay-send:'

export type RelayChannel = 'dingtalk' | 'feishu'

export const CHANNEL_LABEL: Record<RelayChannel, string> = { dingtalk: '钉钉', feishu: '飞书' }

export interface Candidate {
  id: string
  name: string
  title?: string
}

export interface RelayDraft {
  draftId: string
  /** 发起人所在会话（p2p chatId）：命令只认这个会话 */
  chatId: string
  requesterId: string
  requesterName?: string
  /** 回话走哪个渠道（= 发起人所在平台，不是收件人平台） */
  replyVia: RelayChannel
  replyTo?: string
  /** 发起人是在私聊里说的话：回执引用原消息但不进话题流 */
  dm?: boolean
  /** 要发去的平台 */
  channel: RelayChannel
  /** 用户原话里的收件人名字 */
  name: string
  body: string
  recipient?: Candidate
  candidates: Candidate[]
  status: 'choosing' | 'drafting' | 'sent' | 'cancelled'
  updatedAt: string
}

export interface ParsedTask {
  channel: RelayChannel
  name: string
  body: string
}

export const CandidateSchema = z.object({
  id: z.string(),
  name: z.string(),
  title: z.string().optional(),
})

const DraftSchema = z.object({
  draftId: z.string().min(1),
  chatId: z.string().min(1),
  requesterId: z.string().min(1),
  requesterName: z.string().optional(),
  replyVia: z.enum(['dingtalk', 'feishu']),
  replyTo: z.string().optional(),
  dm: z.boolean().optional(),
  channel: z.enum(['dingtalk', 'feishu']),
  name: z.string(),
  body: z.string(),
  recipient: CandidateSchema.optional(),
  candidates: z.array(CandidateSchema).default([]),
  status: z.enum(['choosing', 'drafting', 'sent', 'cancelled']),
  updatedAt: z.string(),
})

const ConfigSchema = z
  .object({
    /** 找人：capability-query 的 query.run 工具名（缺了就回「这个渠道暂时查不了人」） */
    dingtalkSearchTool: z.string().default('dingtalk.contact.search'),
    feishuSearchTool: z.string().default('feishu.contact.search'),
    /** 草稿与待选有效期：过时不认，也不会悄悄发 */
    ttlMinutes: z.number().positive().default(30),
    sendWords: z.array(z.string()).default(['发', '发送', '确认发送']),
    /** 前缀里用 ASCII 冒号：解析前会把全角 `：` 归一成半角 */
    editPrefixes: z.array(z.string()).default(['改:']),
    switchPrefixes: z.array(z.string()).default(['换人:']),
    cancelWords: z.array(z.string()).default(['取消', '不发', '算了']),
    /** 这些来源的消息不参与：自己发出的历史轮询不该触发新草稿或命令 */
    ignoreSources: z.array(z.string()).default(['source-dingtalk-sent']),
    maxBodyChars: z.number().int().positive().default(2000),
    /**
     * 用户没说发钉钉还是飞书时走哪个渠道。
     * 实测：真说「把结论发给张三」的人是多数，让他为了一句代发补一句「发钉钉」很不合理；
     * 草稿里会写明渠道，且必须回「发」才真发，所以默认值不会造成误发。
     */
    defaultChannel: z.enum(['dingtalk', 'feishu']).default('dingtalk'),
    maxCandidates: z.number().int().positive().default(8),
    /** 回放窗口 = 有效期 × 该倍数：重启后还能捡回未完成的草稿 */
    lookbackFactor: z.number().positive().default(2),
    /** 解析阶段取多少条最近消息当上下文（「把结论发给张三」里的「结论」只能从这里来）。 */
    historyLimit: z.number().int().positive().max(50).default(10),
  })
  .strict()

type Config = z.infer<typeof ConfigSchema>

const pending = new Set<Promise<void>>()

/** 等所有后台任务落地（停机与测试共用）：事件处理窗只有 5s，慢活必须在这儿收口。 */
export async function idle(): Promise<void> {
  while (pending.size) await Promise.allSettled([...pending])
}

/**
 * 找人：按姓名解析成「发给谁」。缺字段一律不猜。
 *
 * 带上最近上下文：用户说的「把结论发给张三」「把这个发给他」里的正文指代的是**上文的结论**，
 * 只给当前这一句，模型不可能知道「结论」是什么，只能留空——实测就是这样卡住的。
 */
export function buildParseTask(text: string, context: { who: string; text: string }[] = []): string {
  const lines = [
    '把下面这条消息拆成「发给谁 + 发什么」，只输出一个 JSON 对象，不要解释、不要代码围栏：',
    '{"channel":"dingtalk|feishu","name":"收件人姓名","body":"要发出去的正文"}',
    '规则：',
    '- channel 只能是 dingtalk 或 feishu；消息里说不清是哪个平台就填空字符串。',
    '- name 是人名或对方 id；说不清发给谁就填空字符串。',
    '- body 是要发给对方的内容，保留原来的换行；不要把整句话复述进来。',
    '- 如果正文是在说「上文/刚才/结论/这个」，就从下面的上下文里**改写出一段可以直接发给对方的正文**（不是复述，是整理成能独立看懂的一段话）。',
    '- 上下文里也找不到对应内容时，body 留空：宁可让人再补一句，也不要猜。',
  ]
  if (context.length) {
    lines.push('', '上下文（从旧到新，供你判断「结论/这个」指什么；可能为空）')
    for (const c of context) lines.push(`${c.who}：${c.text}`)
  }
  lines.push('', '消息：', '---', text)
  return lines.join('\n')
}

/**
 * 解析模型输出 → 三字段。缺收件人或正文就追问；
 * **没说渠道不算缺**——默认发钉钉，草稿里会写明渠道，发之前还要你回「发」确认。
 */
export function parseRelayTask(
  raw: string,
  maxBodyChars = 2000,
  defaultChannel: RelayChannel = 'dingtalk',
): { ok: true; task: ParsedTask } | { ok: false; reason: string } {
  const parsed = extractJson(raw)
  const schema = z.object({
    channel: z.string().optional(),
    name: z.string().optional(),
    body: z.string().optional(),
  })
  const r = schema.safeParse(parsed)
  if (!r.success) return { ok: false, reason: '没能从这句话里拆出结构' }
  const said = (r.data.channel ?? '').trim().toLowerCase()
  const channel: RelayChannel = said === 'feishu' ? 'feishu' : said === 'dingtalk' ? 'dingtalk' : defaultChannel
  const name = (r.data.name ?? '').trim()
  if (!name) return { ok: false, reason: '没说发给谁' }
  const body = (r.data.body ?? '').trim()
  if (!body) return { ok: false, reason: '没说要发什么' }
  return {
    ok: true,
    task: { channel, name, body: body.length > maxBodyChars ? body.slice(0, maxBodyChars) : body },
  }
}

/** 只有这四种命令词：别的正文一概不当命令（避免把聊天内容当指令）。 */
export type Command =
  | { kind: 'send' }
  | { kind: 'cancel' }
  | { kind: 'edit'; body: string }
  | { kind: 'switch'; name: string }
  | { kind: 'pick'; index: number }
  | { kind: 'none' }

export function parseCommand(text: string, cfg: Pick<Config, 'sendWords' | 'editPrefixes' | 'switchPrefixes' | 'cancelWords'>): Command {
  const raw = (text ?? '').trim()
  if (!raw) return { kind: 'none' }
  // 前缀命令在「第一个冒号」处切：前半截归一后比对，后半截（正文）保持原样。
  const colon = raw.search(/[:：]/)
  if (colon > 0) {
    const head = `${raw.slice(0, colon).trim().replace(/\s+/g, '')}:`
    const rest = raw.slice(colon + 1).trim()
    if (cfg.editPrefixes.some((p) => normalizeHead(p) === head)) return { kind: 'edit', body: rest }
    if (cfg.switchPrefixes.some((p) => normalizeHead(p) === head)) return { kind: 'switch', name: rest }
  }
  const exact = raw.replace(/：/g, ':').replace(/\s+/g, '')
  if (cfg.sendWords.some((w) => w.replace(/\s+/g, '') === exact)) return { kind: 'send' }
  if (cfg.cancelWords.some((w) => w.replace(/\s+/g, '') === exact)) return { kind: 'cancel' }
  if (/^\d{1,2}$/.test(exact)) return { kind: 'pick', index: Number(exact) }
  return { kind: 'none' }
}

function normalizeHead(prefix: string): string {
  return `${prefix.replace(/[:：]\s*$/, '').replace(/\s+/g, '')}:`
}

const ID_KEYS: Record<RelayChannel, readonly string[]> = {
  // 钉钉直发只认 openDingTalkId：拿 userId 顶上去等于发错人，宁可报「没拿到 id」
  dingtalk: ['openDingTalkId', 'open_dingtalk_id', 'openDingTalkID'],
  feishu: ['open_id', 'openId'],
}

const NAME_KEYS = ['name', 'nick', 'nickname', 'display_name', 'localized_name', 'user_name', 'userName', 'en_name']
const TITLE_KEYS = ['title', 'position', 'job_title', 'jobTitle', 'department', 'dept']

function pickString(o: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const k of keys) {
    const v = o[k]
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return undefined
}

function collectPersons(channel: RelayChannel, node: unknown, out: Record<string, unknown>[], depth = 0): void {
  if (depth > 5 || node === null || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const x of node) collectPersons(channel, x, out, depth + 1)
    return
  }
  const o = node as Record<string, unknown>
  // 本人形似（有 id 或名字键）才算候选，否则继续往下挖信封（{count, users:[…]} / {ok, data}）
  if (pickString(o, ID_KEYS[channel]) ?? pickString(o, NAME_KEYS)) {
    out.push(o)
    return
  }
  for (const v of Object.values(o)) collectPersons(channel, v, out, depth + 1)
}

/** 查询工具的 stdout → 候选列表；认不出就返回空（调用方回「没找到」）。 */
export function parseContacts(channel: RelayChannel, stdout: string): Candidate[] {
  const parsed = extractJson(stdout)
  if (parsed === null) return []
  const raw: Record<string, unknown>[] = []
  collectPersons(channel, parsed, raw)
  const out: Candidate[] = []
  const seen = new Set<string>()
  for (const o of raw) {
    const id = pickString(o, ID_KEYS[channel]) ?? ''
    const name = pickString(o, NAME_KEYS) ?? ''
    if (!id && !name) continue
    const key = `${id}|${name}`
    if (seen.has(key)) continue
    seen.add(key)
    const title = pickString(o, TITLE_KEYS)
    out.push({ id, name: name || id, ...(title ? { title } : {}) })
  }
  return out
}

/** 用户直接把 id 丢过来（「给 openId 都行」）时不再查人。 */
export function looksLikeId(channel: RelayChannel, value: string): boolean {
  const v = value.trim()
  if (!v) return false
  if (channel === 'feishu') return /^ou_[A-Za-z0-9_-]{6,}$/.test(v)
  return /^Dd[A-Za-z0-9_-]{16,}$/.test(v)
}

/** 回给发起人的草稿正文：正文 + 四条命令，人看得懂下一步回什么。 */
export function draftText(d: RelayDraft, cfg: Pick<Config, 'sendWords' | 'editPrefixes' | 'switchPrefixes' | 'cancelWords' | 'ttlMinutes'>): string {
  const to = d.recipient ? `${d.recipient.name}${d.recipient.title ? `（${d.recipient.title}）` : ''}` : '（还没选人）'
  return [
    `【草稿·未发送】${CHANNEL_LABEL[d.channel]} → ${to}`,
    '',
    d.body,
    '',
    '—— 回下面一条就行：',
    `${cfg.sendWords[0]}：现在就发`,
    `${cfg.editPrefixes[0]}<正文>：换掉上面的正文`,
    `${cfg.switchPrefixes[0]}<姓名>：换收件人`,
    `${cfg.cancelWords[0]}：丢掉这条草稿`,
    `（${cfg.ttlMinutes} 分钟内有效，没回「${cfg.sendWords[0]}」不会发出去）`,
  ].join('\n')
}

/** 重名时的一条选择：序号 + 名字 + 职务 + id 尾号（同名的两个人靠职务区分）。 */
export function choiceText(d: RelayDraft, cfg: Pick<Config, 'cancelWords' | 'switchPrefixes'>): string {
  const lines = d.candidates.map((c, i) => {
    const tail = c.id ? ` · ${c.id.slice(-6)}` : ''
    return `${i + 1}. ${c.name}${c.title ? ` · ${c.title}` : ''}${tail}`
  })
  return [
    `找到 ${d.candidates.length} 个「${d.name}」，回序号选一个：`,
    ...lines,
    `也可以 ${cfg.switchPrefixes[0]}<更完整的姓名> 重新找，或 ${cfg.cancelWords[0]}。`,
  ].join('\n')
}

/** 飞书私聊的卡片正文：收件人平台发出去的那条消息本体。 */
export function outboundCard(d: RelayDraft): Record<string, unknown> {
  const from = d.requesterName ? `${d.requesterName} 转达` : '转达'
  return {
    config: { wide_screen_mode: true },
    header: { template: 'blue', title: { tag: 'plain_text', content: from } },
    elements: [{ tag: 'markdown', content: d.body }],
  }
}

export const manifest: ManifestV2 = {
  v: 2,
  id: 'scenario-relay',
  roles: ['scenario'],
  wants: ['ai.ask', 'query.run', 'event.query', 'notify.reply', 'notify.dm.send', 'transport.dingtalk.direct'],
  on: ['distribution.decided', 'message.received', 'effect.failed'],
  config: ConfigSchema,
}

export function setup(ctx: PluginContextV2): void {
  const cfg = ctx.config as Config
  const ttlMs = cfg.ttlMinutes * 60_000
  /** chatId → 草稿；只是缓存，真相在事件史里 */
  const drafts = new Map<string, RelayDraft>()

  const nowIso = (): string => new Date().toISOString()

  /** 草稿每次变更落一条事件：重启后按事件史回放，不新增表。 */
  const save = (d: RelayDraft): void => {
    drafts.set(d.chatId, d)
    ctx.emit(DRAFT_KIND, d, {
      dedupeKey: `${d.draftId}:${d.status}:${d.recipient?.id ?? ''}:${hash(d.body)}:${d.updatedAt}`,
      subject: d.chatId,
    })
  }

  const expired = (d: RelayDraft): boolean => {
    const at = Date.parse(d.updatedAt)
    return Number.isNaN(at) || Date.now() - at > ttlMs
  }

  /** 内存没有就回放事件史；拿不到 event.query 只能当没有（不猜）。 */
  const hydrate = async (chatId: string): Promise<RelayDraft | undefined> => {
    const cached = drafts.get(chatId)
    if (cached) return cached
    if (!ctx.has('event.query')) {
      ctx.log('warn', '缺少 event.query，重启后的草稿捡不回来')
      return undefined
    }
    const to = new Date()
    const from = new Date(to.getTime() - ttlMs * cfg.lookbackFactor)
    let rows: { seq: number; payload: unknown }[] = []
    try {
      rows = await ctx.call<{ seq: number; payload: unknown }[]>('event.query', {
        from: from.toISOString(),
        to: to.toISOString(),
        kinds: [DRAFT_KIND],
        limit: 500,
      })
    } catch (err) {
      ctx.log('warn', `回放草稿失败：${err instanceof Error ? err.message : String(err)}`)
      return undefined
    }
    let latest: RelayDraft | undefined
    for (const row of [...rows].sort((a, b) => a.seq - b.seq)) {
      const parsed = DraftSchema.safeParse(row.payload)
      if (!parsed.success || parsed.data.chatId !== chatId) continue
      latest = parsed.data
    }
    if (!latest) return undefined
    if (latest.status !== 'choosing' && latest.status !== 'drafting') return undefined
    if (expired(latest)) {
      ctx.log('info', `草稿 ${latest.draftId} 已过期，不认命令`)
      return undefined
    }
    drafts.set(chatId, latest)
    return latest
  }

  type ReplyTo = Pick<RelayDraft, 'chatId' | 'requesterId' | 'replyVia' | 'replyTo' | 'dm'>

  /** 回发起人的私聊：飞书走 notify.reply，钉钉走按 openDingtalkId 直发。 */
  const say = async (to: ReplyTo, text: string, opSuffix: string): Promise<boolean> => {
    const opKey = `relay-reply:${opSuffix}`
    if (to.replyVia === 'feishu') {
      if (!ctx.has('notify.reply')) {
        ctx.log('warn', '缺少 notify.reply，转达场景回不了话')
        return false
      }
      await ctx.submit(
        'notify.reply',
        {
          target: {
            channel: 'feishu',
            chatId: to.chatId,
            ...(to.replyTo ? { messageId: to.replyTo } : {}),
            // 私聊里引用但不建话题；群里回执仍回到根消息所在话题
            ...(to.dm ? { inThread: false } : {}),
          },
          text,
        },
        opKey,
      )
      return true
    }
    if (!ctx.has('transport.dingtalk.direct')) {
      ctx.log('warn', '缺少 transport.dingtalk.direct，转达场景回不了钉钉私聊')
      return false
    }
    await ctx.submit('transport.dingtalk.direct', { target: { openDingtalkId: to.requesterId }, text }, opKey)
    return true
  }

  type Lookup = { ok: true; items: Candidate[] } | { ok: false; reason: string }

  /** 查人：只走 query.run 白名单工具；缺能力/未知工具/非 0 退出都给出人话原因。 */
  const lookup = async (channel: RelayChannel, name: string): Promise<Lookup> => {
    if (!ctx.has('query.run')) return { ok: false, reason: '这个渠道暂时查不了人（查询能力不在线）' }
    const tool = channel === 'dingtalk' ? cfg.dingtalkSearchTool : cfg.feishuSearchTool
    let r: { code: number; stdout: string; stderr: string; error?: string }
    try {
      r = await ctx.call<{ code: number; stdout: string; stderr: string; error?: string }>('query.run', {
        tool,
        params: { query: name },
      })
    } catch (err) {
      return { ok: false, reason: `这个渠道暂时查不了人：${err instanceof Error ? err.message : String(err)}` }
    }
    if (r.code < 0) return { ok: false, reason: `这个渠道暂时查不了人：${r.error ?? `查询没跑起来（code=${r.code}）`}` }
    if (r.code > 0) {
      const detail = firstLine(r.stderr) || firstLine(r.stdout) || `退出码 ${r.code}`
      return { ok: false, reason: `找人失败（${tool}）：${detail}` }
    }
    return { ok: true, items: parseContacts(channel, r.stdout) }
  }

  /**
   * 把「名字」变成收件人：命中 1 人 → 出草稿；0 人 / 多人 / 查不了都要说清楚。
   * 草稿对象在这里被就地改写并落库，随后回话。
   */
  const resolve = async (draft: RelayDraft, name: string, tag: string): Promise<void> => {
    draft.name = name
    draft.updatedAt = nowIso()
    if (looksLikeId(draft.channel, name)) {
      draft.recipient = { id: name, name }
      draft.candidates = []
      draft.status = 'drafting'
      save(draft)
      await say(draft, draftText(draft, cfg), `${tag}:draft`)
      return
    }
    const found = await lookup(draft.channel, name)
    if (!found.ok) {
      // 没查成人就不落草稿：下一次「换人：」也无从改起，直接把原因回给对方。
      await say(draft, `${found.reason}。换个名字，或直接把 openId 发我。`, `${tag}:fail`)
      return
    }
    if (!found.items.length) {
      await say(draft, `没找到「${name}」，换个名字或给 openId 都行。`, `${tag}:none`)
      return
    }
    if (found.items.length === 1) {
      const only = found.items[0]!
      if (!only.id) {
        await say(
          draft,
          `找到了「${only.name}」，但没拿到可发送的 id（${CHANNEL_LABEL[draft.channel]}直发要 ${
            draft.channel === 'dingtalk' ? 'openDingTalkId' : 'open_id'
          }）。换个关键字，或直接把 id 发我。`,
          `${tag}:noid`,
        )
        return
      }
      draft.recipient = only
      draft.candidates = []
      draft.status = 'drafting'
      save(draft)
      await say(draft, draftText(draft, cfg), `${tag}:draft`)
      return
    }
    draft.candidates = found.items.slice(0, cfg.maxCandidates)
    draft.recipient = undefined
    draft.status = 'choosing'
    save(draft)
    await say(draft, choiceText(draft, cfg), `${tag}:choice`)
  }

  /** 真正发出去：只有走到这里才会产生对外发言，且同一草稿只会成功入队一次。 */
  const deliver = async (draft: RelayDraft, trigger: string): Promise<void> => {
    const recipient = draft.recipient
    if (!recipient?.id) {
      await say(draft, '还没有收件人，没发出去。先回序号选人，或 换人：<姓名>。', `${trigger}:norecipient`)
      return
    }
    if (!draft.body.trim()) {
      await say(draft, '正文是空的，没发出去。先用 改：<正文> 补上内容。', `${trigger}:nobody`)
      return
    }
    const opKey = `${SEND_OP_PREFIX}${draft.draftId}`
    const to = `${recipient.name}${recipient.title ? `（${recipient.title}）` : ''}`
    try {
      const r =
        draft.channel === 'feishu'
          ? await submitFeishuDm(draft, opKey)
          : await submitDingtalkDirect(draft, opKey)
      if (r.duplicate) {
        await say(draft, `这条草稿已经发过一次了，不重复发送（草稿 ${draft.draftId}）。`, `${trigger}:dup`)
        return
      }
      draft.status = 'sent'
      draft.updatedAt = nowIso()
      save(draft)
      await say(draft, `已发给 ${to}（${CHANNEL_LABEL[draft.channel]}）。草稿 ${draft.draftId}。`, `${trigger}:sent`)
    } catch (err) {
      await say(draft, `没发出去：${err instanceof Error ? err.message : String(err)}`, `${trigger}:error`)
    }
  }

  const submitFeishuDm = async (draft: RelayDraft, opKey: string) => {
    if (!ctx.has('notify.dm.send')) throw new Error('飞书私聊发卡能力不在线（notify.dm.send）')
    return ctx.submit('notify.dm.send', { userId: draft.recipient!.id, card: outboundCard(draft) }, opKey)
  }

  const submitDingtalkDirect = async (draft: RelayDraft, opKey: string) => {
    if (!ctx.has('transport.dingtalk.direct')) throw new Error('钉钉直发能力不在线（transport.dingtalk.direct）')
    return ctx.submit(
      'transport.dingtalk.direct',
      { target: { openDingtalkId: draft.recipient!.id }, text: draft.body },
      opKey,
    )
  }

  /** 新请求：拆解 → 找人 → 回草稿。任何一步失败都回一句人话，不静默。 */
  const startRequest = async (event: Event): Promise<void> => {
    const replyTo = event.rootId ?? event.externalId
    const base: RelayDraft = {
      draftId: `draft-${event.id}`,
      chatId: event.channel.id,
      requesterId: event.actor.id,
      ...(event.actor.name ? { requesterName: event.actor.name } : {}),
      replyVia: event.source.startsWith('source-dingtalk') ? 'dingtalk' : 'feishu',
      ...(replyTo ? { replyTo } : {}),
      ...(event.channel.kind === 'dm' ? { dm: true } : {}),
      channel: 'dingtalk',
      name: '',
      body: '',
      candidates: [],
      status: 'choosing',
      updatedAt: nowIso(),
    }
    if (!ctx.has('ai.ask')) {
      await say(base, '暂时不能转达：解析能力不在线（ai.ask 未装配）。', `${event.id}:noai`)
      return
    }
    let raw = ''
    // 取最近上下文给解析用：少了它，「把结论发给张三」这类指代永远解析不出正文
    let context: { who: string; text: string }[] = []
    if (ctx.has('state.history.fetch')) {
      try {
        const h = await ctx.call<{ items?: { actor?: { name?: string; id?: string }; text?: string }[] }>(
          'state.history.fetch',
          { source: event.source, channelId: event.channel.id, before: event.receivedAt, limit: cfg.historyLimit },
        )
        context = (h?.items ?? [])
          .map((it) => ({ who: it.actor?.name ?? it.actor?.id ?? '某人', text: (it.text ?? '').slice(0, 300) }))
          .filter((c) => c.text.trim().length > 0)
      } catch (err) {
        ctx.log('warn', `转达取上下文失败（继续解析）：${err instanceof Error ? err.message : String(err)}`)
      }
    }
    try {
      const r = await ctx.call<{ text: string }>('ai.ask', { task: buildParseTask(event.text ?? '', context) })
      raw = r?.text ?? ''
    } catch (err) {
      await say(base, `暂时不能转达：解析失败（${err instanceof Error ? err.message : String(err)}）。`, `${event.id}:aierr`)
      return
    }
    const parsed = parseRelayTask(raw, cfg.maxBodyChars, cfg.defaultChannel)
    if (!parsed.ok) {
      await say(
        base,
        `没看懂这条要转给谁、转什么：${parsed.reason}。可以这样说：「发给 张三：正文 内容」。`,
        `${event.id}:parse`,
      )
      return
    }
    base.channel = parsed.task.channel
    base.body = parsed.task.body
    await resolve(base, parsed.task.name, event.id)
  }

  /** 命令：只有存在未过期草稿、且是本人回话时才处理。 */
  const handleCommand = async (event: Event): Promise<void> => {
    const draft = await hydrate(event.channel.id)
    if (!draft) return
    // p2p 里只有两个人，仍按发起人 id 收口：群里说「发」不能替别人发
    if (draft.requesterId !== event.actor.id) return
    // 已经发过的草稿：重复「发」要给一句回执（不是静默，也不是重发）
    if (draft.status === 'sent') {
      if (parseCommand(event.text, cfg).kind === 'send') {
        await say(
          draft,
          `这条草稿已经发过一次了，不重复发送（草稿 ${draft.draftId}）。要再发一条请重新发起转达。`,
          `${event.id}:dup`,
        )
      }
      return
    }
    if (draft.status !== 'choosing' && draft.status !== 'drafting') return
    if (expired(draft)) {
      draft.status = 'cancelled'
      draft.updatedAt = nowIso()
      save(draft)
      await say(draft, `这条草稿已经过期（超过 ${cfg.ttlMinutes} 分钟），没有发出去。`, `${event.id}:expired`)
      return
    }
    const cmd = parseCommand(event.text, cfg)
    if (cmd.kind === 'send') return deliver(draft, event.id)
    if (cmd.kind === 'cancel') {
      draft.status = 'cancelled'
      draft.updatedAt = nowIso()
      save(draft)
      await say(draft, '已丢弃这条草稿，没有发出去。', `${event.id}:cancel`)
      return
    }
    if (cmd.kind === 'edit') {
      if (!cmd.body) {
        await say(draft, `正文不能为空。格式：${cfg.editPrefixes[0]}<正文>`, `${event.id}:editempty`)
        return
      }
      draft.body = cmd.body.length > cfg.maxBodyChars ? cmd.body.slice(0, cfg.maxBodyChars) : cmd.body
      draft.updatedAt = nowIso()
      save(draft)
      await say(draft, draftText(draft, cfg), `${event.id}:edited`)
      return
    }
    if (cmd.kind === 'switch') {
      if (!cmd.name) {
        await say(draft, `格式：${cfg.switchPrefixes[0]}<姓名>`, `${event.id}:switchempty`)
        return
      }
      await resolve(draft, cmd.name, event.id)
      return
    }
    if (cmd.kind === 'pick') {
      if (draft.status !== 'choosing') {
        await say(
          draft,
          `现在没在选人。回「${cfg.sendWords[0]}」就发，或「${cfg.cancelWords[0]}」。`,
          `${event.id}:notpicking`,
        )
        return
      }
      const chosen = draft.candidates[cmd.index - 1]
      if (!chosen) {
        await say(draft, `没有第 ${cmd.index} 个，只有 ${draft.candidates.length} 个候选。`, `${event.id}:pickrange`)
        return
      }
      if (!chosen.id) {
        await say(draft, `这个候选没拿到可发送的 id，换个关键字或直接把 id 发我。`, `${event.id}:picknoid`)
        return
      }
      draft.recipient = chosen
      draft.candidates = []
      draft.status = 'drafting'
      draft.updatedAt = nowIso()
      save(draft)
      await say(draft, draftText(draft, cfg), `${event.id}:picked`)
      return
    }
    // 认不出的回话：把命令词再念一遍，不猜、不动草稿
    await say(
      draft,
      draft.status === 'choosing'
        ? `还在选人：回序号选一个，或「${cfg.switchPrefixes[0]}<姓名>」「${cfg.cancelWords[0]}」。`
        : `草稿还在等你确认：回「${cfg.sendWords[0]}」就发，「${cfg.editPrefixes[0]}<正文>」改正文，「${cfg.switchPrefixes[0]}<姓名>」换人，「${cfg.cancelWords[0]}」丢弃。`,
      `${event.id}:hint`,
    )
  }

  const track = (task: Promise<void>): void => {
    pending.add(task)
    void task.catch((err: unknown) => {
      ctx.log('error', `转达任务失败：${err instanceof Error ? err.message : String(err)}`)
    })
    void task.finally(() => pending.delete(task))
  }

  ctx.on('distribution.decided', (e) => {
    const p = e.payload as { event?: Event; route?: { intent?: string } }
    const event = p.event
    // 只在路由判出 relay 时动手；别的意图一概不碰
    if (!event || p.route?.intent !== 'relay') return
    if (cfg.ignoreSources.includes(event.source)) return
    // 拆解要调模型（秒级到分钟级），不能占住 5s 的事件投递窗
    track(startRequest(event))
  })

  ctx.on('message.received', (e) => {
    const event = e.payload as Event
    if (!event?.channel?.id) return
    if (cfg.ignoreSources.includes(event.source)) return
    track(handleCommand(event))
  })

  // 发送失败（走了发件箱重试仍是 dead）要回明确原因，不能静默
  ctx.on('effect.failed', (e) => {
    const cause = e.causedBy ?? ''
    if (!cause.startsWith(SEND_OP_PREFIX)) return
    const draftId = cause.slice(SEND_OP_PREFIX.length)
    const draft = [...drafts.values()].find((d) => d.draftId === draftId)
    if (!draft) {
      ctx.log('warn', `发送失败但找不到草稿：${draftId}`)
      return
    }
    const p = e.payload as { error?: string }
    // 不再重试：同一草稿的幂等键已用掉，重发可能真的发两遍。要重发就重新发起一次转达。
    track(
      say(
        draft,
        `发送失败：${p.error ?? '原因未知'}。这条草稿不会再自动重试，需要的话重新发起一次转达。`,
        `${draftId}:failed:${e.id}`,
      ).then(() => undefined),
    )
  })
}

/** 模板去重用的短指纹（不引哈希库，长度够了）。 */
function hash(text: string): string {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

function firstLine(text: string): string {
  const line = text.split('\n').map((l) => l.trim()).find((l) => l.length > 0) ?? ''
  return line.length > 160 ? `${line.slice(0, 160)}…` : line
}

export async function stop(_ctx: PluginContextV2): Promise<void> {
  await idle()
}
