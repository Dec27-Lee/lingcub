import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

/**
 * 配置页的策略编辑器是页面里的脚本（不是独立模块），所以这里把 <script> 整段放进最小 DOM 桩里跑：
 * 验证的是**真行为**——卡片怎么画、条件怎么说、弹窗读表单后草稿变成什么、写错时拦不拦。
 * 不依赖浏览器：`q`/`qa` 只用到 querySelector/querySelectorAll，桩够用。
 */
const html = readFileSync(new URL('../../../src/desktop/app-page.html', import.meta.url), 'utf8')
const script = html.match(/<script>([\s\S]*)<\/script>/)?.[1] ?? ''
const FIELDS = [
  { path: 'auto_reply.enabled', label: '启用自动回复', kind: 'bool', group: '自动回复' },
  { path: 'auto_reply.policies', label: '自动回复策略', kind: 'policies', group: '自动回复' },
]

function mount(fieldsOverride?: Array<Record<string, unknown>>) {
  const nodes = new Map<string, Record<string, unknown>>()
  const lists = new Map<string, unknown[]>()
  const el = (over: Record<string, unknown> = {}) =>
    Object.assign(
      {
        hidden: true,
        value: '',
        checked: false,
        innerHTML: '',
        textContent: '',
        href: '',
        dataset: {},
        style: {},
        classList: { toggle() {}, add() {}, remove() {} },
        addEventListener() {},
        appendChild() {},
        scrollIntoView() {},
        querySelector: () => null,
        querySelectorAll: () => [],
        onclick: null,
        onchange: null,
      },
      over,
    )
  const document = {
    querySelector: (sel: string) => nodes.get(sel) ?? el(),
    querySelectorAll: (sel: string) => lists.get(sel) ?? [],
    addEventListener() {},
    activeElement: null,
    visibilityState: 'visible',
  }
  const src = `${script}
return { settingsPage, policiesEditor, condText, readPolicyForm, policyProblem, confirmPolicy, render, loadState,
  setPage: (p) => { page = p },
  setState: (s) => { state = s }, setDraft: (d) => { policyDraft = d }, getDraft: () => policyDraft,
  setEdit: (b) => { editBuffer = b }, setIndex: (i) => { editingIndex = i } }`
    .replace('__TOKEN__', JSON.stringify('t'))
    .replace('__FIELDS__', JSON.stringify(fieldsOverride ?? FIELDS))
    .replace(
      '__OWNERS__',
      JSON.stringify([
        { owner: 'core', label: '通用配置', segment: 'core' },
        { owner: 'scenario-analysis', label: '分析', segment: 'scenarios.analysis' },
      ]),
    )
  const probe = new Function(
    'document',
    'window',
    'location',
    'fetch',
    'setInterval',
    'setTimeout',
    'confirm',
    'alert',
    'navigator',
    src,
  )(
    document,
    { addEventListener() {} },
    { hash: '' },
    async () => ({ ok: true, json: async () => ({ ok: true }) }),
    () => 0,
    () => 0,
    () => true,
    () => {},
    { userAgent: 'probe' },
  )
  const node = (sel: string, over: Record<string, unknown> = {}) => {
    const n = el(over)
    nodes.set(sel, n)
    return n
  }
  const list = (sel: string, items: unknown[]) => lists.set(sel, items)
  return { probe, node, list, nodes }
}

test('配置页：自动回复策略画成卡片，条件说成人话', () => {
  const { probe } = mount()
  probe.setState({
    values: {
      'auto_reply.enabled': true,
      'auto_reply.policies': [
        {
          reply: '会话刚才卡住了，继续完成任务',
          enabled: true,
          triggers: [
            { when: 'stopped', match: [{ mode: 'prefix', text: 'API Error:' }] },
            { when: 'busy', busySeconds: 1800 },
          ],
        },
        { reply: '继续刚才那件事', enabled: false, triggers: [{ when: 'stopped', afterSeconds: 900 }] },
      ],
    },
  })
  const page: string = probe.settingsPage()
  assert.equal((page.match(/policy-card/g) ?? []).length, 2, '两条策略两张卡')
  assert.ok(page.includes('会话刚才卡住了，继续完成任务'), '回复内容当标题')
  assert.ok(page.includes('policy-card off'), '关掉的策略要看得出来')
  assert.ok(page.includes('这一轮结束了') && page.includes('回复以「API Error:」'), '停止 + 前缀匹配')
  assert.ok(page.includes('还在跑') && page.includes('运行超过 1800 秒'), '运行中 + 时长')
  assert.ok(page.includes('安静 900 秒后'), '结束之后等 N 秒')
  assert.ok(page.includes('＋ 新增一条') && page.includes('先命中的那条生效'), '新增入口与顺序说明')
  for (const hook of ['data-policy-edit', 'data-policy-del', 'data-policy-up', 'data-policy-down']) {
    assert.ok(page.includes(hook), `缺 ${hook}`)
  }
})

test('配置页：编辑弹窗读表单，空匹配行不写进草稿', () => {
  const { probe, node, list } = mount()
  probe.setDraft([])
  probe.setIndex(-1)
  probe.setEdit({ reply: '', enabled: true, triggers: [{ when: 'stopped' }] })
  node('#policyReply', { value: '  新的一句  ' })
  const row = {
    querySelector: (sel: string) =>
      sel === '[data-match-mode]' ? { value: 'prefix' } : sel === '[data-match-text]' ? { value: '  ' } : null,
  }
  list('[data-cond]', [
    {
      dataset: { cond: '0' },
      querySelector: (sel: string) =>
        sel === '[data-cond-when]' ? { value: 'stopped' } : sel === '[data-cond-after]' ? { value: '0' } : null,
      querySelectorAll: (sel: string) => (sel === '.match-row' ? [row] : []),
    },
  ])
  probe.confirmPolicy()
  const draft = probe.getDraft()
  assert.equal(draft.length, 1)
  assert.equal(draft[0].reply, '新的一句', '两端空白要去掉')
  assert.equal(draft[0].triggers[0].match, undefined, '空匹配行不落草稿（prefix 空串会匹配一切）')
  assert.equal(draft[0].triggers[0].afterSeconds, undefined, '0 秒等于「一结束就判」，不写进草稿')
})

test('配置页：空回复与 busy 缺秒数都拦得住', () => {
  const { probe, node } = mount()
  probe.setDraft([{ reply: '原有的', enabled: true, triggers: [{ when: 'stopped' }] }])
  probe.setIndex(-1)
  probe.setEdit({ reply: '  ', enabled: true, triggers: [{ when: 'stopped' }] })
  node('#policyReply', { value: '  ' })
  const err = node('#policyErr', { innerHTML: '' })
  probe.confirmPolicy()
  assert.equal(probe.getDraft().length, 1, '写错的不许塞进草稿')
  assert.ok(String(err.innerHTML).includes('不能为空'), '要说明哪里不对')
  assert.match(String(probe.policyProblem({ reply: 'x', triggers: [{ when: 'busy' }] })), /大于 0/)
})

test('配置页：带 #/settings 直接打开时，配置到了要补画一次', async () => {
  const { probe, node } = mount()
  const view = node('#view')
  probe.setPage('settings')
  probe.render()
  assert.ok(String(view.innerHTML).includes('读取配置中'), 'state 还没到，先显示读取中')
  await probe.loadState()
  // 以前这里会永远停在「读取配置中」：settingsDrawn 已经是 true，而 loadState 只在概览/消息页重画
  assert.ok(String(view.innerHTML).includes('自动回复策略'), '配置到了要自动补画，不能一直停在读取中')
})

// 「自动回复」在通用配置里排到第 8 组（前面 141 个字段），只靠滚动找不到：
// 多组时必须给出左侧目录，并且每组带可跳转的锚点。
test('配置页：多组时出目录与锚点', () => {
  const { probe } = mount([
    { path: 'a.one', label: 'A', kind: 'number', group: 'g1' },
    { path: 'b.two', label: 'B', kind: 'bool', group: 'g2' },
  ])
  probe.setState({ values: {} })
  probe.setPage('settings')
  const html = String(probe.settingsPage())
  assert.match(html, /class="settings-toc"/, '多组要有目录')
  assert.match(html, /data-toc="0"/)
  assert.match(html, /data-toc="1"/)
  assert.match(html, /id="grp-1"/, '目录要能跳到第二组')
  assert.ok(!html.includes('settings-layout-single'), '多组不能走单栏')
})

test('配置页：只有一组时不出目录', () => {
  const { probe } = mount([{ path: 'a.one', label: 'A', kind: 'number', group: 'g1' }])
  probe.setState({ values: {} })
  probe.setPage('settings')
  const html = String(probe.settingsPage())
  assert.ok(!html.includes('settings-toc"'), '单组不出目录')
  assert.match(html, /settings-layout-single/)
})
