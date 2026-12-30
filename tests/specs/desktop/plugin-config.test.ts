import assert from 'node:assert/strict'
import { test } from 'node:test'
import { configOwnerViews, pluginLabel, type ConfigSectionOwners } from '../../../src/desktop/plugin-config.ts'
import type { ConfigField } from '../../../src/kernel/config-schema.ts'

function field(path: string): ConfigField {
  return { path, label: path, kind: 'text', group: '其它' }
}

function sections(part: Partial<ConfigSectionOwners> = {}): ConfigSectionOwners {
  return { sources: {}, channels: {}, classifiers: {}, scenarios: {}, ...part }
}

test('配置归属：核心字段进 core，排第一', () => {
  const views = configOwnerViews([field('mode'), field('log.level')], sections())
  assert.equal(views.length, 1)
  const core = views[0]
  assert.ok(core)
  assert.equal(core.owner, 'core')
  assert.equal(core.label, '通用配置')
  assert.equal(core.segment, 'core')
  assert.deepEqual(
    core.fields.map((f) => f.path),
    ['mode', 'log.level'],
  )
  // 字段上也要带归属，页面按 f.owner 过滤
  assert.deepEqual(
    core.fields.map((f) => f.owner),
    ['core', 'core'],
  )
})

test('配置归属：scenarios.analysis 归到分析插件', () => {
  const views = configOwnerViews(
    [field('mode'), field('scenarios.analysis.budgetUsd'), field('scenarios.analysis.enabled')],
    sections({ scenarios: { analysis: 'scenario-analysis' } }),
  )
  assert.deepEqual(
    views.map((v) => v.owner),
    ['core', 'scenario-analysis'],
  )
  const analysis = views[1]
  assert.ok(analysis)
  assert.equal(analysis.label, '分析')
  assert.equal(analysis.segment, 'scenarios.analysis')
  assert.deepEqual(
    analysis.fields.map((f) => f.path),
    ['scenarios.analysis.budgetUsd', 'scenarios.analysis.enabled'],
  )
  assert.equal(analysis.fields[0]?.owner, 'scenario-analysis')
})

test('配置归属：段名查不到插件时落回 core，字段不丢', () => {
  const views = configOwnerViews(
    [field('sources.ghost.token'), field('channels.feishu.defaultChatId')],
    sections({ sources: { dingtalk: 'source-dingtalk' } }),
  )
  assert.equal(views.length, 1, '认不出的段不该新起 owner')
  const core = views[0]
  assert.ok(core)
  assert.equal(core.owner, 'core')
  assert.equal(core.segment, 'core')
  assert.deepEqual(
    core.fields.map((f) => f.path),
    ['sources.ghost.token', 'channels.feishu.defaultChatId'],
    '不丢字段：查不到插件的段也留在 core 里',
  )
})

test('配置归属：executor_policies 字段整片跳过', () => {
  const views = configOwnerViews(
    [
      field('mode'),
      field('executor_policies'),
      field('executor_policies.claude.maxTurns'),
      field('executor_policies.dsh.headless'),
    ],
    sections(),
  )
  assert.deepEqual(
    views.flatMap((v) => v.fields.map((f) => f.path)),
    ['mode'],
    '执行器策略是平台事实，不上页面',
  )
})

test('配置归属：未登记插件 id 用去前缀的名字', () => {
  const views = configOwnerViews(
    [field('sources.imap-mail.token')],
    sections({ sources: { 'imap-mail': 'source-imap-mail' } }),
  )
  const mail = views[0]
  assert.ok(mail)
  assert.equal(mail.owner, 'source-imap-mail')
  assert.equal(mail.label, 'imap-mail')
  assert.equal(mail.segment, 'sources.imap-mail')
  // 登记过的 id 仍走中文名表
  assert.equal(pluginLabel('scenario-focus-dm'), '重点私聊')
  assert.equal(pluginLabel('core'), '通用配置')
})

test('配置归属：core 第一，其余按中文名排，同名按插件 id', () => {
  const views = configOwnerViews(
    [
      field('scenarios.focus.token'),
      field('mode'),
      field('sources.feishu-im.token'),
      field('scenarios.console.workspaceMax'),
      field('channels.dingtalk.token'),
      field('scenarios.analysis.budgetUsd'),
    ],
    sections({
      sources: { 'feishu-im': 'source-feishu-im' },
      channels: { dingtalk: 'channel-dingtalk' },
      scenarios: {
        focus: 'scenario-focus-dm',
        console: 'scenario-console',
        analysis: 'scenario-analysis',
      },
    }),
  )
  assert.deepEqual(
    views.map((v) => v.label),
    ['通用配置', '钉钉频道', '飞书消息', '分析', '控制台', '重点私聊'],
    'core 第一；其余按 zh-CN 中文名排（钉 < 飞 < 分 < 控 < 重）',
  )
  assert.deepEqual(
    views.map((v) => v.segment),
    [
      'core',
      'channels.dingtalk',
      'sources.feishu-im',
      'scenarios.analysis',
      'scenarios.console',
      'scenarios.focus',
    ],
  )

  // 中文名撞车时按插件 id 兜底，保证顺序稳定
  const tied = configOwnerViews(
    [field('sources.zz.token'), field('channels.aa.token')],
    sections({ sources: { zz: 'source-dup' }, channels: { aa: 'channel-dup' } }),
  )
  assert.deepEqual(
    tied.map((v) => v.owner),
    ['channel-dup', 'source-dup'],
  )
})
