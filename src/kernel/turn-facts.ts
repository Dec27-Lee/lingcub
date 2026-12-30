/**
 * 自动回复要的会话事实：这一轮说了什么、标题写了什么、还在跑吗、安静了多久。
 *
 * 为什么不用 `sessions` 表里的 `last_text` / `last_stop_at`：
 *   那两个字段只在 Stop 钩子到达时写。claude 报 API Error 那一轮**钩子常常不来**——
 *   2026-11-30 实测：会话已经接进飞书、状态卡一直在刷新，但 `last_stop_at` 是空的、
 *   `last_text` 还是上一轮的话，于是「本轮结束 + 正文以 API Error 开头」永远不成立。
 *   转录是另一条事实线：报错至少会落在标题（`ai-title`，那次是「API Error 响应中断」），
 *   正文里也可能有；转录的 mtime 还能直接判「多久没动了」。
 *
 * 代价：每 `pollSeconds`（默认 5 秒）× 活跃会话数读一次转录尾部，跟参考项目 probe.js 同量级。
 *
 * 转录目录可用 `LINGCUB_CLAUDE_PROJECTS_DIR` 覆盖（测试与「claude 装到别处」用）。
 */

import { statSync } from 'node:fs'

import { findDshTranscript, lastDshTurn } from './dsh-transcript.ts'
import { currentTurn, findTranscript, transcriptTitle } from './transcript.ts'

/**
 * 转录这么久没动，就认为这一轮不再产出了。
 * 90 秒：长思考/长工具调用也很少这么久不写一行；调小会把「正在想」判成「停了」，
 * 调大则报错之后要干等更久才补那句话。
 */
export const BUSY_WINDOW_MS = 90_000

export interface TurnFacts {
  /** 本轮最后一句助手正文（可能为空：报错轮次经常没有正文） */
  text: string
  /** 窗口标题（claude 的 ai-title / custom-title），报错信息经常只在这里 */
  title?: string
  /** 这一轮还在产出吗（转录 90 秒内有写入） */
  busy: boolean
  /** 不忙时：安静了多久 */
  idleSeconds?: number
  /** 在忙时：这一轮跑了多久 */
  busySeconds?: number
}

/** 读转录得出事实；没有转录（老会话、文件被清掉）返回 null，由调用方退回库里的记录。 */
export function turnFacts(
  session: { executor: string; sessionId?: string },
  now = Date.now(),
  opts: { projectsDir?: string } = {},
): TurnFacts | null {
  if (!session.sessionId) return null
  const projectsDir = opts.projectsDir ?? process.env.LINGCUB_CLAUDE_PROJECTS_DIR
  const file =
    session.executor === 'dsh' ? findDshTranscript(session.sessionId) : findTranscript(session.sessionId, projectsDir)
  if (!file) return null
  let mtimeMs: number
  try {
    mtimeMs = statSync(file).mtimeMs
  } catch {
    return null
  }
  const quietMs = Math.max(0, now - mtimeMs)
  const busy = quietMs < BUSY_WINDOW_MS

  if (session.executor === 'dsh') {
    // dsh 只有「已结束的轮次」可读：没有结束标记就是还在跑
    const turn = lastDshTurn(file)
    return {
      text: turn?.text ?? '',
      busy,
      idleSeconds: busy ? undefined : quietMs / 1000,
      busySeconds: busy ? (turn?.endedAt ? (now - turn.endedAt) / 1000 : quietMs / 1000) : undefined,
    }
  }

  const turn = currentTurn(file)
  const startedAt = turn.startedAt ? Date.parse(turn.startedAt) : Number.NaN
  return {
    text: turn.said ?? '',
    // 只在**本轮还没有正文**时才把标题当「它说了什么」：报错打断的轮次就是这个形态
    // （用户刚发指令、模型还没产出正文就断了，标题写着「API Error 响应中断」）。
    // 本轮已经有正文时不看标题——claude 的标题会停留在上一轮的名字上，
    // 拿它比对会把「正常收尾的一轮」误判成报错（2026-11-30 差点在用户正用着的窗口里误发）。
    title: turn.said ? undefined : transcriptTitle(file),
    busy,
    idleSeconds: busy ? undefined : quietMs / 1000,
    busySeconds: busy ? (Number.isFinite(startedAt) ? (now - startedAt) / 1000 : quietMs / 1000) : undefined,
  }
}
