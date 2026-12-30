import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

/**
 * 主题脚本是纯浏览器脚本（不是模块），所以放进最小桩里跑：
 * 验的是真行为——三档选择、跟随系统、持久化、切换后立刻改 data-theme。
 */
const src = readFileSync(new URL('../../../src/desktop/ui/theme.js', import.meta.url), 'utf8')

interface Stub {
  root: {
    attrs: Record<string, string>
    style: Record<string, string>
    setAttribute(k: string, v: string): void
    getAttribute(k: string): string
  }
  store: Map<string, string>
  events: string[]
  probe: { pref(): string; theme(): string; set(p: string): void }
  setSystemDark(on: boolean): void
}

function mount(opts: { saved?: string; systemDark?: boolean; search?: string } = {}): Stub {
  const attrs: Record<string, string> = {}
  // 原生控件（滚动条、标题栏、表单）的明暗由 html 上的 color-scheme 决定，
  // 桩里必须有 style，否则测不到「暗色页配浅色原生滚动条」这个回归
  const style: Record<string, string> = {}
  const root = {
    attrs,
    style,
    setAttribute(k: string, v: string) {
      attrs[k] = v
    },
    getAttribute(k: string) {
      return attrs[k]
    },
  }
  const store = new Map<string, string>()
  if (opts.saved) store.set('lingcub.theme', opts.saved)
  const events: string[] = []
  let dark = opts.systemDark ?? false
  const listeners: ((e: { matches: boolean }) => void)[] = []
  const mq = {
    get matches() {
      return dark
    },
    addEventListener(_: string, fn: (e: { matches: boolean }) => void) {
      listeners.push(fn)
    },
  }
  const windowStub = {
    matchMedia: () => mq,
    addEventListener() {},
    location: { search: opts.search ?? '' },
    dispatchEvent(e: { detail?: unknown }) {
      events.push(String((e as { type?: string }).type ?? 'event'))
      return true
    },
  }
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  }
  const documentStub = { documentElement: root }
  const CustomEventStub = class {
    type: string
    detail: unknown
    constructor(type: string, init?: { detail?: unknown }) {
      this.type = type
      this.detail = init?.detail
    }
  }
  new Function('window', 'document', 'localStorage', 'CustomEvent', src)(
    windowStub,
    documentStub,
    localStorage,
    CustomEventStub,
  )
  const probe = (windowStub as unknown as { LingcubTheme: Stub['probe'] }).LingcubTheme
  return {
    root,
    store,
    events,
    probe,
    setSystemDark(on: boolean) {
      dark = on
      for (const fn of listeners) fn({ matches: on })
    },
  }
}

test('主题：默认跟随系统，系统是暗就贴暗', () => {
  const s = mount({ systemDark: true })
  assert.equal(s.root.getAttribute('data-theme'), 'dark')
  assert.equal(s.root.getAttribute('data-theme-pref'), 'auto')
})

test('主题：原生控件明暗跟着走（color-scheme），否则暗色页面挂浅色滚动条', () => {
  const dark = mount({ systemDark: true })
  assert.equal(dark.root.style.colorScheme, 'dark', '暗色要把 html 的 color-scheme 设成 dark')

  const light = mount({ systemDark: false })
  assert.equal(light.root.style.colorScheme, 'light')
})

test('主题：手动选了亮/暗就压过系统，并持久化', () => {
  const s = mount({ systemDark: true })
  s.probe.set('light')
  assert.equal(s.root.getAttribute('data-theme'), 'light')
  assert.equal(s.store.get('lingcub.theme'), 'light')

  s.probe.set('dark')
  assert.equal(s.root.getAttribute('data-theme'), 'dark')
  assert.equal(s.store.get('lingcub.theme'), 'dark')
  assert.ok(s.events.includes('lingcub:theme'), '切换要广播，页面好同步按钮态')
})

test('主题：上次的选择要记住；选回自动后跟系统走', () => {
  const s = mount({ saved: 'dark', systemDark: false })
  assert.equal(s.root.getAttribute('data-theme'), 'dark', '刷新后仍是上次选的暗色')
  s.probe.set('auto')
  assert.equal(s.root.getAttribute('data-theme'), 'light', '自动 = 跟系统（此时系统是亮）')
  s.setSystemDark(true)
  assert.equal(s.root.getAttribute('data-theme'), 'dark', '系统切暗要立刻跟上')
})

test('主题：地址栏 ?theme=dark 这一次强制暗色，且不写持久化', () => {
  const s = mount({ search: '?theme=dark', systemDark: false })
  assert.equal(s.root.getAttribute('data-theme'), 'dark')
  assert.equal(s.store.get('lingcub.theme'), undefined, '强制只是这一次，不该存起来')
  s.probe.set('light')
  assert.equal(s.root.getAttribute('data-theme'), 'light', '手动点了就以手动为准')
})
