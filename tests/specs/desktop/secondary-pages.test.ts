import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

/**
 * 二级页面（追踪页、插件 iframe）必须与主面板共用同一套样式。
 *
 * 以前 `/trace` 是内联在 server.ts 里的一整页 HTML：自带 monospace 字体、内联 `<style>`、
 * 一套独立颜色——主面板改了 token，它完全不动。这里把「共用」钉成判据。
 */

const read = (rel: string): string => readFileSync(new URL(`../../../${rel}`, import.meta.url), 'utf8')
const trace = read('src/desktop/trace-page.html')
const pluginIndex = read('src/plugins/scenario-analysis/ui/index.html')
const pluginHeader = read('src/plugins/scenario-analysis/ui/header.html')
const server = read('src/desktop/server.ts')

test('二级页：追踪页引用三层样式与主题脚本，不自己写颜色', () => {
  for (const href of ['/ui/tokens.css', '/ui/components.css', '/ui/layout.css', '/ui/scrollbar.css']) {
    assert.ok(trace.includes(`href="${href}`), `追踪页要引用 ${href}，否则主面板换色它不跟`)
  }
  assert.match(trace, /<script src="\/ui\/theme\.js/, '要有主题脚本，否则明暗切不跟')
  assert.ok(!/<style>/.test(trace), '不能自己写 <style>：样式只存在 ui/*.css 一处')
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(trace), '不能出现颜色字面量')
})

test('二级页：追踪页用组件类拼装，不用裸标签裸样式', () => {
  for (const cls of ['page-head', 'page-body', 'section', 'table-wrap', 'btn', 'input', 'empty', 'tag']) {
    assert.ok(trace.includes(cls), `要用组件类 .${cls}`)
  }
  assert.match(trace, /__UI_TOKEN__/, '静态资源要带令牌占位符')
  assert.match(trace, /__TOKEN__/, '接口调用要带令牌占位符')
})

test('二级页：插件 iframe 页共用同一套 token 与组件', () => {
  for (const page of [pluginIndex, pluginHeader]) {
    assert.match(page, /\/ui\/tokens\.css/, '插件页要引 token，否则颜色字体各写一份')
    assert.match(page, /\/ui\/components\.css/, '插件页要引组件库')
  }
  assert.ok(!/ui-monospace/.test(pluginIndex), '插件页不能自己指定 monospace 字体栈')
  assert.ok(!/ui-monospace/.test(pluginHeader), '插槽页不能自己指定 monospace 字体栈')
})

test('二级页：/ui/ 静态资源不校验令牌（插件 iframe 带不上令牌）', () => {
  // 插件静态页本身免令牌；它引用的样式若还要令牌，iframe 里会 403、整页无样式
  assert.match(
    server,
    /const staticForIframe = url\.pathname\.startsWith\('\/plugin-ui\/'\) \|\| url\.pathname\.startsWith\('\/ui\/'\)/,
    '/ui/ 要与 /plugin-ui/ 一样免令牌，白名单已在 uiAsset 里收口',
  )
  // 免令牌的必须只有静态资源，接口一律要令牌
  assert.match(server, /if \(!staticForIframe && url\.searchParams\.get\('t'\) !== token\)/)
})

test('二级页：追踪页从文件懒读，不再内联在 server.ts 里', () => {
  assert.ok(!server.includes('const TRACE_PAGE'), '内联整页 HTML 会让样式与主面板脱节，应该读文件')
  assert.match(server, /trace-page\.html/, '要读 trace-page.html')
})
