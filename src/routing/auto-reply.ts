/**
 * 自动回复策略（纯函数，不碰文件不碰网络——参考项目 policy.js 的同款判据）。
 *
 * 一条策略 = **一句自动回复 + 一组触发条件**，任意条件命中就发这句话；
 * 策略从上往下扫、先命中的生效，同一策略内的条件也从上往下。
 *
 * 时机只有两种：
 *   stopped：这一轮结束了，可带 afterSeconds（「安静太久」就是 stopped + 900，不填 = 一结束就判）
 *   busy：还在跑且已跑满 busySeconds
 * 比对可选、逐行自带方式：prefix / contains / regex（大小写不敏感，正则写错当作不命中）；
 * 整组留空就只看时机。
 */

export type MatchMode = 'prefix' | 'contains' | 'regex'

export interface MatchItem {
  mode: MatchMode
  text: string
}

export interface Trigger {
  when: 'stopped' | 'busy'
  /** 结束后再等这么多秒才判（0/不填 = 一结束就判） */
  afterSeconds?: number
  /** busy 时：已经跑了这么多秒 */
  busySeconds?: number
  match?: MatchItem[]
}

export interface Policy {
  reply: string
  enabled?: boolean
  triggers: Trigger[]
}

/** 采集到的会话事实 */
export interface Facts {
  /** 本轮最后一句助手正文 */
  text?: string
  /**
   * 窗口标题（claude 的 `ai-title`）。
   *
   * 为什么要拿标题一起比对：API Error 这类异常**不一定落进助手正文**——2026-11-30 实测
   * 那个会话的转录里，「API Error」只出现在工具结果里，真正的报错只有标题写着「API Error 响应中断」，
   * 终端上那句 `● API Error: The response stopped arriving.` 根本没进转录。
   * 只比正文的话，这种「卡在报错上」的轮次永远匹配不到。
   */
  title?: string
  busy: boolean
  /** 安静了多久（本轮结束后经过的秒数） */
  idleSeconds?: number
  /** 这一轮跑了多久 */
  busySeconds?: number
}

export interface Decision {
  reply: string
  why: string
  policyIndex: number
  triggerIndex: number
}

const norm = (t: string): string => t.replace(/\r\n/g, '\n').trim()

/** 正文或标题任一命中就算命中：报错信息可能只落在其中一处（见 Facts.title）。 */
function textMatches(trigger: Trigger, f: Facts): boolean {
  const items = trigger.match ?? []
  if (!items.length) return true // 不填匹配文本 = 这类时机一律触发
  const candidates = [norm(f.text ?? ''), norm(f.title ?? '')].filter(Boolean)
  if (!candidates.length) return false
  return candidates.some((t) =>
    items.some(({ mode, text: m }) => {
      const hay = t.toLowerCase()
      const needle = m.toLowerCase()
      if (mode === 'prefix') return hay.startsWith(needle)
      if (mode === 'contains') return hay.includes(needle)
      try {
        return new RegExp(m).test(t)
      } catch {
        return false // 正则写错当作不命中，别卡住其他条件
      }
    }),
  )
}

function describe(trigger: Trigger): string {
  const items = trigger.match ?? []
  if (!items.length) return '不限内容'
  return items.map((m) => `${m.mode}:${m.text}`).join(' 或 ')
}

/** 单个条件是否命中；不命中返回 null（而不是 false，方便带出命中原因）。 */
export function triggerHits(trigger: Trigger, f: Facts): string | null {
  const when = trigger.when ?? 'stopped'

  if (when === 'stopped') {
    if (f.busy) return null // 正在跑的一轮不算「停下」
    const need = Number(trigger.afterSeconds) || 0
    // 只在要求等的时候才看时间：need=0 时不该被「安静 0 秒」这种边界挡掉
    if (need > 0 && !(Number(f.idleSeconds ?? -1) >= need)) return null
    if (!textMatches(trigger, f)) return null
    return need > 0
      ? `本轮已结束并安静 ${Math.round(Number(f.idleSeconds ?? 0))} 秒（${describe(trigger)}）`
      : `本轮已结束（${describe(trigger)}）`
  }

  // busy：还在跑且跑得够久——消息会进窗口输入队列，等这一轮结束就接上，不打断
  const need = Number(trigger.busySeconds) || 0
  if (!f.busy) return null
  if (!(Number(f.busySeconds ?? -1) >= need)) return null
  if (!textMatches(trigger, f)) return null
  return `已跑 ${Math.round(Number(f.busySeconds ?? 0))} 秒（${describe(trigger)}）`
}

/** 选出该发的那一句；没有命中返回 null。 */
export function decideAutoReply(policies: readonly Policy[] | undefined, facts: Facts): Decision | null {
  const list = policies ?? []
  for (let pi = 0; pi < list.length; pi++) {
    const p = list[pi]!
    if (p.enabled === false) continue // 关掉的策略永不触发
    for (let ti = 0; ti < p.triggers.length; ti++) {
      const why = triggerHits(p.triggers[ti]!, facts)
      if (why) return { reply: p.reply, why, policyIndex: pi, triggerIndex: ti }
    }
  }
  return null
}

/**
 * 把页面/手写交上来的策略草稿规范成能落盘的结构；写错了直接抛错（不猜、不静默丢掉整条）。
 *
 * 为什么要规范化：页面上「再加一条」会先落空行，用户可能留半截；而这些草稿一旦原样写进配置，
 * **空匹配文本会变成「匹配一切」**（prefix 下空串对任何文本都 startsWith 成立），
 * 冷却一过就会反复触发。所以落盘前在这里统一收口：
 *   · reply 去空白后必须非空；
 *   · 触发条件至少一个，when 缺省 stopped；
 *   · stopped 的 afterSeconds 只保留 >0（0 = 一结束就判，等于不填）；
 *   · busy 必须带 busySeconds > 0，且不许带匹配文本（这一轮还没结束，没有「最后一句」可比）；
 *   · match 兼容旧写法字符串（视为 contains）；数组里 text 去空白后为空的项丢掉，丢完为空就不保留 match。
 */
export function normalizePolicies(input: unknown): Policy[] {
  if (input === undefined || input === null) return []
  if (!Array.isArray(input)) throw new Error('策略要写成一组，每条含 reply 与 triggers')
  const out: Policy[] = []
  for (let i = 0; i < input.length; i++) {
    const raw = input[i] as unknown
    const at = `第 ${i + 1} 条策略`
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error(`${at}不是对象`)
    const p = raw as Record<string, unknown>
    const reply = typeof p.reply === 'string' ? p.reply.trim() : ''
    if (!reply) throw new Error(`${at}：自动回复内容不能为空`)
    if (!Array.isArray(p.triggers) || !p.triggers.length) throw new Error(`${at}：至少要配一个触发条件`)
    const triggers: Trigger[] = []
    for (let j = 0; j < p.triggers.length; j++) {
      const t = p.triggers[j] as unknown
      const where = `${at}第 ${j + 1} 个触发条件`
      if (typeof t !== 'object' || t === null || Array.isArray(t)) throw new Error(`${where}不是对象`)
      const src = t as Record<string, unknown>
      const when = src.when === undefined ? 'stopped' : src.when
      if (when !== 'stopped' && when !== 'busy') throw new Error(`${where}：when 只能是 stopped 或 busy`)

      const match = normalizeMatch(src.match, where)
      if (when === 'busy') {
        if (match.length) throw new Error(`${where}：还在跑的时候不能按内容匹配（这一轮还没结束，没有「最后一句」）`)
        const busySeconds = Number(src.busySeconds)
        if (!Number.isFinite(busySeconds) || busySeconds <= 0) {
          throw new Error(`${where}：when=busy 时必须填已跑多少秒（大于 0）`)
        }
        triggers.push({ when, busySeconds })
        continue
      }

      const trigger: Trigger = { when }
      if (src.afterSeconds !== undefined && src.afterSeconds !== null) {
        const after = Number(src.afterSeconds)
        if (!Number.isFinite(after) || after < 0) throw new Error(`${where}：结束之后等多少秒必须是 0 或更大的数`)
        if (after > 0) trigger.afterSeconds = after
      }
      if (match.length) trigger.match = match
      triggers.push(trigger)
    }
    out.push({ reply, enabled: p.enabled !== false, triggers })
  }
  return out
}

function normalizeMatch(raw: unknown, where: string): MatchItem[] {
  if (raw === undefined || raw === null || raw === '') return []
  // 旧写法：整组就一个字符串，语义是「包含」
  if (typeof raw === 'string') {
    const text = raw.trim()
    return text ? [{ mode: 'contains', text }] : []
  }
  if (!Array.isArray(raw)) throw new Error(`${where}：匹配文本要写成一组 { mode, text }`)
  const out: MatchItem[] = []
  for (const item of raw) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new Error(`${where}：匹配文本要写成 { mode, text }`)
    }
    const m = item as Record<string, unknown>
    const text = typeof m.text === 'string' ? m.text.trim() : ''
    if (!text) continue // 空行 = 没填，不是错误；留着会变成「匹配一切」
    const mode = m.mode === 'prefix' || m.mode === 'contains' || m.mode === 'regex' ? m.mode : 'prefix'
    out.push({ mode, text })
  }
  return out
}

/** 校验一条策略；返回问题描述或 null。写错的策略要能报出来，不能悄悄不生效。 */
export function policyProblem(p: Policy): string | null {
  if (!p.reply?.trim()) return '自动回复内容不能为空'
  if (!Array.isArray(p.triggers) || !p.triggers.length) return '至少要配一个触发条件'
  for (let i = 0; i < p.triggers.length; i++) {
    const t = p.triggers[i]!
    if (t.when !== 'stopped' && t.when !== 'busy') return `第 ${i + 1} 个触发条件：when 只能是 stopped 或 busy`
    if (t.when === 'busy' && (t.match?.length ?? 0) > 0) {
      // 这一轮还没结束，手边只有上一轮最后一句，按它比对是错的语义
      return `第 ${i + 1} 个触发条件：busy 时不能填比对文本`
    }
  }
  return null
}
