import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const html = readFileSync(new URL('../../../src/desktop/app-page.html', import.meta.url), 'utf8')

test('桌面壳：占位符与固定菜单区存在', () => {
  assert.ok(html.includes('__TOKEN__'))
  assert.ok(html.includes('__FIELDS__'))
  assert.ok(html.includes('id="uiNav"') || html.includes('id="pluginNav"'))
  assert.ok(html.includes('data-page="overview"'))
  assert.ok(html.includes('data-page="settings"'))
  assert.ok(html.includes('id="drawer"'))
  assert.ok(html.includes('lingcub.request'))
  assert.ok(html.includes('id="paletteBackdrop"'))
  assert.ok(html.includes('id="msgSearch"'))
})

test('桌面壳：iframe 插槽不携带宿主令牌并启用 sandbox', () => {
  assert.ok(html.includes('sandbox="allow-scripts"'))
  assert.ok(!html.includes('x.url+?t='))
})

test('桌面壳：自动回复策略是结构化编辑器，不是 JSON 文本框', () => {
  // 页面上按 kind 选控件：policies 走卡片 + 编辑弹窗，json 才退化成文本框
  assert.ok(html.includes("f.kind==='policies'"), '要有 policies 分支')
  assert.ok(html.includes('function policiesEditor'), '要有策略卡片列表')
  assert.ok(html.includes('function renderPolicyEditor'), '要有编辑弹窗')
  assert.ok(html.includes('data-policy-edit'), '每条策略要能编辑')
  assert.ok(html.includes('data-policy-del'), '每条策略要能删除')
  assert.ok(html.includes('data-cond-when'), '触发条件要能选时机')
  assert.ok(html.includes('data-match-text'), '匹配文本要能逐条增删')
  // 草稿不能空匹配行直接落盘：页面先丢掉，服务端还会再收口
  assert.ok(html.includes('空行 = 没填'), '空匹配行要在页面侧就丢掉')
})

test('桌面壳：样式来自 token/组件/布局三层，页面里不写死颜色', () => {
  for (const f of ['tokens.css', 'components.css', 'layout.css']) {
    assert.ok(html.includes(`/ui/${f}`), `缺 ${f} 引用`)
  }
  assert.ok(html.includes('/ui/theme.js'), '主题脚本要在首屏前加载（避免亮一下再变暗）')
  assert.ok(!html.includes('<style>'), '页面里不该再有内联 <style>')
  assert.ok(!/#[0-9a-f]{6}/i.test(html), '页面里不该出现写死的颜色值')
})

test('桌面壳：主题三档切换与配置按插件出菜单', () => {
  assert.ok(html.includes('data-theme-pref="auto"'))
  assert.ok(html.includes('data-theme-pref="light"'))
  assert.ok(html.includes('data-theme-pref="dark"'))
  assert.ok(html.includes('LingcubTheme.set'), '切换要落到 theme.js 的持久化接口')
  assert.ok(html.includes('__OWNERS__'), '插件配置菜单由内核算好注入')
  assert.ok(html.includes('id="settingsNav"'), '侧栏要有插件配置分组')
  assert.ok(html.includes("FIELDS.filter(f=>(f.owner||'core')===settingsOwner)"), '配置页按 owner 过滤字段')
  assert.ok(html.includes('data-settings-owner'), '每个插件配置项要能点')
})
