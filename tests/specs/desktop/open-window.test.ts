import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { appWindowArgs, browserCandidates, openAppWindow, planWindow } from '../../../src/desktop/open-window.ts'

/**
 * 快捷方式要能「点一下就看见界面」，靠的是这一层：挑浏览器 + 开 `--app` 窗口。
 *
 * 这里只断言**决策**和**传参**，不真起浏览器进程（起子进程的副作用留给人工验收）。
 */

test('开窗：装了 Chrome 就用无地址栏 --app 窗口', () => {
  const plan = planWindow('http://127.0.0.1:1234/?t=abc', 'win32', (p) => p.includes('Chrome'))
  assert.ok(plan.bin.includes('chrome.exe'), `应挑 Chrome，实际 ${plan.bin}`)
  const args = appWindowArgs('http://127.0.0.1:1234/?t=abc')
  assert.equal(args[0], '--app=http://127.0.0.1:1234/?t=abc', '要带 --app，否则会开带地址栏的普通标签页')
  assert.ok(args.some((a) => a === '--window-size=1280,860'), '要带窗口尺寸')
  assert.ok(
    !args.some((a) => a.startsWith('--user-data-dir')),
    '没传 profileDir 就不加 --user-data-dir（浏览器在跑时会转交给老进程）',
  )
})

test('开窗：给了 profileDir 才加 --user-data-dir，并关掉首启页与网络/扩展那堆东西', () => {
  const args = appWindowArgs('http://127.0.0.1:1234/', { profileDir: 'E:/repo/data/ui-profile' })
  assert.ok(
    args.includes('--user-data-dir=E:/repo/data/ui-profile'),
    '必须给专用 profile：否则浏览器已在跑时请求转交老进程，--window-size/--window-position 被丢弃',
  )
  for (const flag of ['--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync']) {
    assert.ok(args.includes(flag), `要带 ${flag}：全新 profile 不关这些会长到几百 MB 并弹首启页`)
  }
})

test('开窗：页面必须声明 favicon，否则任务栏显示浏览器自己的图标', () => {
  // Chromium 的任务栏图标取页面 favicon 的 16px 帧——不声明就一眼看着像浏览器
  const page = readFileSync(new URL('../../../src/desktop/app-page.html', import.meta.url), 'utf8')
  assert.match(page, /<link rel="icon" href="\/ui\/favicon\.ico/, '要有 <link rel="icon"> 指向 /ui/favicon.ico')
  const server = readFileSync(new URL('../../../src/desktop/server.ts', import.meta.url), 'utf8')
  assert.match(server, /'favicon\.ico'/, 'favicon 要在 /ui/ 白名单里，否则 404')
  assert.match(server, /image\/x-icon/, 'favicon 要给图标 Content-Type，给成 text/javascript 浏览器不认')
})

test('开窗：不能给窗口进程加 windowsHide（加了窗口会建出来但隐藏）', () => {
  // windowsHide 把 STARTUPINFO 设成 SW_HIDE，而浏览器开第一个窗口用 SW_SHOWDEFAULT →
  // 窗口建出来却是隐藏的，表现为「双击没反应」
  const src = readFileSync(new URL('../../../src/desktop/open-window.ts', import.meta.url), 'utf8')
  const spawnCall = src.slice(src.indexOf('spawnFn(plan.bin'))
  assert.ok(
    !spawnCall.slice(0, 200).includes('windowsHide'),
    '开窗的 spawn 不能带 windowsHide',
  )
})

test('开窗：Chrome 不在时退到 Edge（Windows 一定有 Edge）', () => {
  const plan = planWindow('http://127.0.0.1:1234/', 'win32', (p) => p.includes('Edge'))
  assert.ok(plan.bin.includes('msedge.exe'), `应退到 Edge，实际 ${plan.bin}`)
  assert.ok(plan.args[0].startsWith('--app='), 'Edge 同样要 --app')
})

test('开窗：一个 Chromium 系都没有时退回系统默认打开方式', () => {
  const win = planWindow('http://127.0.0.1:1234/', 'win32', () => false)
  assert.equal(win.bin, 'cmd')
  assert.deepEqual(win.args, ['/c', 'start', '', 'http://127.0.0.1:1234/'])

  const mac = planWindow('http://127.0.0.1:1234/', 'darwin', () => false)
  assert.equal(mac.bin, 'open')
})

test('开窗：*nix 的命令名不参与存在性判断（Linux 的兜底靠 spawn 报 ENOENT）', () => {
  // 绝对路径要靠 existsSync 判断；PATH 里的命令名不能判断成「不存在」，
  // 否则 Linux 上永远不可能选到 Chrome，全被静默降级成 xdg-open
  const plan = planWindow('http://127.0.0.1:1234/', 'linux', () => false)
  assert.equal(plan.bin, 'google-chrome', 'PATH 里的命令名要照选，别因为探不到文件就跳过')
})

test('开窗：子进程要 detached + 不继承 IO，否则关掉入口脚本窗口会连带杀掉浏览器', () => {
  const calls: Array<{ bin: string; args: string[]; opts: Record<string, unknown> }> = []
  const fakeSpawn = ((bin: string, args: string[], opts: Record<string, unknown>) => {
    calls.push({ bin, args, opts })
    const child = new EventEmitter() as EventEmitter & { unref(): void }
    child.unref = () => {}
    // 真 spawn 成功后会发 'spawn'；只有收到它才算「窗口起来了」
    setTimeout(() => child.emit('spawn'), 0)
    return child
  }) as unknown as Parameters<typeof openAppWindow>[2]

  const plan = { bin: 'fake-browser', args: ['--app=http://x'] }
  return openAppWindow('http://x', plan, fakeSpawn).then((ok) => {
    assert.equal(ok, true)
    assert.equal(calls.length, 1)
    assert.equal(calls[0]?.bin, 'fake-browser')
    assert.deepEqual(calls[0]?.args, ['--app=http://x'])
    assert.equal(calls[0]?.opts.detached, true)
    assert.equal(calls[0]?.opts.stdio, 'ignore')
  })
})

test('开窗：浏览器不存在时不能抛未捕获异常，只报告失败', () => {
  const fakeSpawn = (() => {
    const child = new EventEmitter() as EventEmitter & { unref(): void }
    child.unref = () => {}
    // spawn 找不到可执行文件时发 'error'；没人接就是未捕获异常，入口脚本会崩
    setTimeout(() => child.emit('error', new Error('ENOENT')), 0)
    return child
  }) as unknown as Parameters<typeof openAppWindow>[2]

  return openAppWindow('http://x', { bin: 'nope', args: [] }, fakeSpawn).then((ok) => {
    assert.equal(ok, false, '要返回 false 而不是让异常冒出去')
  })
})

test('开窗：Windows 候选顺序固定（Chrome 优先，Edge 兜底）', () => {
  const list = browserCandidates('win32')
  assert.equal(list.length, 4)
  assert.ok(list[0]?.includes('Chrome'))
  assert.ok(list.at(-1)?.includes('Edge'))
})
