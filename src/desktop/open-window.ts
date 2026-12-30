/**
 * 用 Chromium/Edge 的 `--app` 起一个无地址栏窗口；都没有就退回系统默认浏览器。
 *
 * 为什么单独一个模块：面板服务（`ui` 子命令）和双击入口（`scripts/launch-ui.mjs`）都要开窗口，
 * 两份实现早晚会跑偏（2026-12-01 就是入口只起服务不开窗，双击等于「什么都没发生」）。
 *
 * 四条要点，全部有实测理由（参考项目 `E:\Develop_E\feishu-bridge-claude\setup\launch-ui.js` 同款做法）：
 *
 *   · **专用 profile**：浏览器已在跑时，新起的进程只是把请求转交给老进程，`--window-size` /
 *     `--window-position` 被直接丢弃，窗口按上次的尺寸复原。给窗口独立 `--user-data-dir` 才会真起
 *     一个新进程；顺带这个窗口与日常浏览互不干扰，任务栏图标也能分开。
 *   · **任务栏图标来自页面 favicon**：Chromium 取页面 favicon 的 16px 帧，再放大到 48。
 *     不声明 favicon 就拿到浏览器自己的图标——那才是「一眼看着像浏览器」的真正原因。
 *   · **不能加 windowsHide**：它把子进程 STARTUPINFO 设成 SW_HIDE，而浏览器开第一个窗口用的正是
 *     SW_SHOWDEFAULT——窗口建出来却是隐藏的，表现为「双击没反应」。浏览器本来就无控制台可藏。
 *   · **开窗成功以 `spawn` 事件为准**，不是 spawn 调用返回；失败只报一行不抛。
 *
 * `planWindow` / `appWindowArgs` 是纯函数，方便测试覆盖决策与传参而不用真起进程。
 */

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

/** 面板窗口默认尺寸：四列 KPI + 设置页两栏，太窄会横向滚动。 */
export const APP_WINDOW_SIZE = '1280,860'

/** 按平台给出候选浏览器可执行文件（Windows 走绝对路径，*nix 走 PATH 里的命令名）。 */
export function browserCandidates(platform: string = process.platform): string[] {
  if (platform === 'win32') {
    return [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    ]
  }
  if (platform === 'darwin') return ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
  return ['google-chrome', 'chromium', 'chromium-browser']
}

export interface WindowArgOptions {
  /** 专用 profile 目录；给了才加 `--user-data-dir`。 */
  profileDir?: string
  /** 窗口尺寸，缺省 `APP_WINDOW_SIZE`。 */
  size?: string
  /** 窗口左上角位置（`x,y`）。 */
  position?: string
}

/**
 * `--app` 窗口参数。
 *
 * 除 `--app` / `--window-size` 外，其余都是「别让这个独立 profile 变胖、别联网、别弹首启页」的开关：
 * 一个全新 profile 若不关这些，Edge 自带的 PDF 扩展等能把空目录几分钟涨到 530MB（参考项目实测）。
 */
export function appWindowArgs(url: string, opts: WindowArgOptions = {}): string[] {
  const args = [
    `--app=${url}`,
    ...(opts.profileDir ? [`--user-data-dir=${opts.profileDir}`] : []),
    `--window-size=${opts.size ?? APP_WINDOW_SIZE}`,
    ...(opts.position ? [`--window-position=${opts.position}`] : []),
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-component-update',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-default-apps',
    '--no-service-autorun',
    '--disable-client-side-phishing-detection',
    '--disk-cache-size=10485760',
  ]
  return args
}

export interface WindowPlan {
  bin: string
  args: string[]
}

/**
 * 决定用哪个浏览器、怎么传参。
 *
 * 有 `--app` 能力的浏览器 → 无地址栏独立窗口；一个都没装 → 用系统默认打开方式（`cmd /c start`、
 * `open`、`xdg-open`），至少能把页面打开。
 *
 * 注意 Windows/macOS 的候选都是绝对路径，能靠 `fileExists` 判；Linux 的候选是 PATH 命令名，
 * 判不了存在性——所以 Linux 上「Chrome 装没装」这件事交给 spawn 自己报 ENOENT，不在这里猜。
 */
export function planWindow(
  url: string,
  platform: string = process.platform,
  fileExists: (p: string) => boolean = existsSync,
  opts: WindowArgOptions = {},
): WindowPlan {
  const candidates = browserCandidates(platform)
  const bin = candidates.find((c) => (c.includes('/') ? fileExists(c) : true))
  // 退回系统默认打开方式时没有 `--app` 能力，多传参数会被当成 URL 的一部分，只给裸 URL
  if (bin) return { bin, args: appWindowArgs(url, opts) }
  if (platform === 'win32') return { bin: 'cmd', args: ['/c', 'start', '', url] }
  if (platform === 'darwin') return { bin: 'open', args: [url] }
  return { bin: 'xdg-open', args: [url] }
}

/** 专用 profile 目录（面板窗口自己的浏览器配置，与日常浏览隔离）。 */
export function appProfileDir(root: string): string {
  return join(root, 'data/ui-profile')
}

/**
 * 真起窗口。等到「确实起来了」或「确定起不来」才返回——不是 spawn 一调用就报成功：
 * 浏览器不存在时 spawn 会在下一个 tick 发 `error`，早退的 true 会骗人。
 *
 * 失败只写一行提示，不抛：调用方多是「反正服务已经起来了」的场景。
 */
export function openAppWindow(
  url: string,
  plan: WindowPlan = planWindow(url),
  spawnFn: typeof spawn = spawn,
): Promise<boolean> {
  return new Promise((done) => {
    let child: ReturnType<typeof spawn>
    try {
      // 故意不加 windowsHide：见文件头注释，加了窗口会建出来但隐藏
      child = spawnFn(plan.bin, plan.args, { detached: true, stdio: 'ignore' })
    } catch (e) {
      process.stderr.write(`打开窗口失败，请手动访问：${url}（${e instanceof Error ? e.message : String(e)}）\n`)
      done(false)
      return
    }
    child.on('error', (e: Error) => {
      process.stderr.write(`打开窗口失败（${plan.bin}）：${e.message}；请手动访问 ${url}\n`)
      done(false)
    })
    child.on('spawn', () => {
      child.unref()
      done(true)
    })
  })
}

/** 起窗口的便捷入口：按项目根准备专用 profile，再开窗。 */
export function openPanelWindow(url: string, root: string): Promise<boolean> {
  const profileDir = appProfileDir(root)
  try {
    mkdirSync(profileDir, { recursive: true })
  } catch {
    // 建不出来就退回不带 profile 的窗口：尺寸可能不生效，但至少能看见界面
  }
  const usable = existsSync(profileDir) ? profileDir : undefined
  return openAppWindow(url, planWindow(url, process.platform, existsSync, { profileDir: usable }))
}
