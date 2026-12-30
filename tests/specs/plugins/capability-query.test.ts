import assert from 'node:assert/strict'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { PluginContextV2 } from '../../../src/domain/plugin-v2.ts'
import * as query from '../../../src/plugins/capability-query/index.ts'

type Impl = (input: unknown) => Promise<unknown> | unknown

type RunResult = { code: number; stdout: string; stderr: string; error?: string }

/** 假上下文：只接 provide，其余成员不会被调用。 */
function load(config: unknown): Map<string, Impl> {
  const provided = new Map<string, Impl>()
  query.setup({
    id: 'capability-query',
    roles: ['capability'],
    config: query.manifest.config.parse(config),
    log: () => {},
    has: () => false,
    call: () => assert.fail('查询能力不调用别的能力'),
    submit: () => assert.fail('查询能力不提交副作用'),
    provide: (name: string, _spec: unknown, impl: Impl) => {
      provided.set(name, impl)
    },
    on: () => {},
    emit: () => ({ seq: 0, duplicate: false }),
    ingest: () => ({ seq: 0, duplicate: false }),
    registerPort: () => {},
  } as unknown as PluginContextV2)
  return provided
}

async function run(provided: Map<string, Impl>, tool: string, params: Record<string, string> = {}) {
  const impl = provided.get('query.run')
  assert.ok(impl, 'setup 必须注册 query.run')
  return (await impl!({ tool, params })) as RunResult
}

function tmpFile(name: string): string {
  return join(mkdtempSync(join(tmpdir(), 'lingcub-query-')), name)
}

/** 假命令：把收到的 argv 原样打成 JSON，用于验证「一个占位符 = 一个 argv 元素」。 */
const ARGV_SCRIPT = 'process.stdout.write(JSON.stringify(process.argv.slice(1)))'

/** 假命令：跑过就落一个标记文件，用于验证「被拒绝时命令真的没起」。 */
function markScript(file: string): string {
  return `require('node:fs').writeFileSync(${JSON.stringify(file)},'ran')`
}

const tool = (over: Record<string, unknown>): Record<string, unknown> => ({
  name: 'fake.tool',
  description: '假工具',
  binary: process.execPath,
  args: ['-e', ARGV_SCRIPT],
  verified: false,
  ...over,
})

test('查询工具表：默认白名单只含读命令，逐条给真实命令形态', () => {
  assert.equal(query.manifest.id, 'capability-query')
  assert.deepEqual(query.manifest.roles, ['capability'])
  assert.deepEqual(
    (query.manifest.provides ?? []).map((p) => [p.name, p.effect]),
    [
      ['query.list', 'none'],
      ['query.run', 'none'],
    ],
  )

  const cfg = query.manifest.config.parse({}) as {
    timeoutMs: number
    maxChars: number
    tools: { name: string; description: string; binary: string; args: string[]; verified: boolean }[]
  }
  assert.equal(cfg.timeoutMs, 30_000)
  assert.equal(cfg.maxChars, 8000)
  assert.deepEqual(cfg.tools.map((t) => t.name).sort(), [
    'dingtalk.calendar-today',
    'dingtalk.chat-history',
    'dingtalk.chat-list',
    'dingtalk.doc-fetch',
    'dingtalk.doc-search',
    'dingtalk.drive-search',
    'dingtalk.person-search',
    'dingtalk.todo-my',
    'feishu.calendar-agenda',
    'feishu.chat-history',
    'feishu.chat-list',
    'feishu.contact-search',
    'feishu.contact-self',
    'feishu.doc-fetch',
    'feishu.drive-search',
    'feishu.messages-search',
    'feishu.minutes-search',
    'feishu.task-my',
    'feishu.wiki-nodes',
  ])

  for (const t of cfg.tools) {
    assert.ok(t.description.length > 0, `${t.name} 必须写清是什么、有没有坑`)
    assert.ok(['lark-cli', 'dws'].includes(t.binary), `${t.name} 的 binary 只认这两条 CLI`)
    // 真实命令形态：域 + 子命令，不是一句话丢过去
    assert.match(t.args[0] ?? '', /^(chat|doc|todo|calendar|drive|contact|im|docs|wiki|task|minutes)$/)
    assert.ok(t.args.length >= 2, `${t.name} 缺子命令`)
    // 只读：默认表里不许出现写入/导出/批量翻页
    for (const a of t.args) {
      assert.doesNotMatch(a, /^\+(export|download|upload|create|update|delete|send|reply)$/, `${t.name} 含写命令`)
      assert.notEqual(a, '--page-all', `${t.name} 不许批量翻页`)
      assert.notEqual(a, '--yes', `${t.name} 不许免确认`)
    }
    assert.notEqual(t.args[0], 'mail', `${t.name} 不许碰邮箱`)
  }

  // 没实测过的必须自己说出来：默认表里只有知识库节点一条
  assert.deepEqual(
    cfg.tools.filter((t) => !t.verified).map((t) => t.name),
    ['feishu.wiki-nodes'],
  )

  // 读飞书用户资源必须 user 身份（bot 是「空成功」）；别人的私聊不给读
  const feishuDocs = cfg.tools.find((t) => t.name === 'feishu.doc-fetch')
  assert.ok(feishuDocs)
  assert.deepEqual(feishuDocs.args.slice(0, 4), ['docs', '+fetch', '--as', 'user'])
  const feishuChat = cfg.tools.find((t) => t.name === 'feishu.chat-history')
  assert.ok(feishuChat)
  assert.ok(!feishuChat.args.includes('--user-id'), '不许按 user-id 读别人的私聊')
})

test('query.list：只给名字/说明/必填参数/是否实测，bin 与模板不外泄', async () => {
  const provided = load({})
  const list = (await provided.get('query.list')!({})) as Record<string, unknown>[]
  assert.equal(list.length, 19)
  const chat = list.find((t) => t.name === 'dingtalk.chat-history')
  assert.ok(chat)
  assert.deepEqual(Object.keys(chat).sort(), ['description', 'name', 'params', 'verified'])
  // 必填参数由 argv 模板推出：模板里出现什么占位符，调用方就得给什么
  assert.deepEqual(chat.params, ['openConversationId', 'limit'])
  assert.equal(chat.verified, true)
  const wiki = list.find((t) => t.name === 'feishu.wiki-nodes')
  assert.deepEqual(wiki?.params, ['spaceId'])
  assert.equal(wiki?.verified, false)
})

test('query.run：参数按模板渲染进 argv，一个占位符一个元素（不拼 shell）', async () => {
  const provided = load({
    tools: [tool({ name: 'fake.argv', args: ['-e', ARGV_SCRIPT, '{{query}}', '{{limit}}'] })],
  })
  // 带空格与分号：要是拼了 shell，这里会被拆成两段甚至执行后半句
  const r = await run(provided, 'fake.argv', { query: 'a b; rm -rf /', limit: '5' })
  assert.equal(r.code, 0)
  assert.equal(r.stderr, '')
  assert.deepEqual(JSON.parse(r.stdout), ['a b; rm -rf /', '5'])
  assert.equal(r.error, undefined)
})

test('query.run：未知工具返回错误，不猜成第一个工具去执行', async () => {
  const sentinel = tmpFile('unknown-tool.ran')
  const provided = load({ tools: [tool({ name: 'fake.mark', args: ['-e', markScript(sentinel)] })] })
  const r = await run(provided, 'nope.missing')
  assert.equal(r.code, -1)
  assert.equal(r.stdout, '')
  assert.match(r.error ?? '', /未知工具：nope\.missing/)
  assert.equal(existsSync(sentinel), false, '未知工具不许执行任何命令')
})

test('query.run：缺必填参数返回错误，不把 {{占位符}} 交给命令', async () => {
  const sentinel = tmpFile('missing-param.ran')
  const provided = load({
    tools: [tool({ name: 'fake.need', args: ['-e', markScript(sentinel), '{{chatId}}'] })],
  })
  const r = await run(provided, 'fake.need', { chatId: '  ' })
  assert.equal(r.code, -1)
  assert.match(r.error ?? '', /缺少必填参数：chatId/)
  assert.equal(existsSync(sentinel), false, '缺参数不许起进程')
})

test('query.run：命令非零退出把 code 与 stderr 带回来，不当成成功', async () => {
  const provided = load({
    tools: [
      tool({
        name: 'fake.fail',
        args: [
          '-e',
          "process.stdout.write('partial');process.stderr.write('boom: fake cli failed');process.exit(3)",
        ],
      }),
    ],
  })
  const r = await run(provided, 'fake.fail')
  assert.equal(r.code, 3)
  assert.equal(r.stdout, 'partial')
  assert.match(r.stderr, /boom: fake cli failed/)
  assert.equal(r.error, undefined, '进程跑过就照实回 code，不编造错误')
})

test('query.run：超长 stdout 按 maxChars 截断', async () => {
  const provided = load({
    maxChars: 100,
    tools: [
      tool({
        name: 'fake.long',
        args: ['-e', "process.stdout.write('x'.repeat(5000))"],
        maxChars: 100,
      }),
    ],
  })
  const r = await run(provided, 'fake.long')
  assert.equal(r.code, 0)
  assert.equal(r.stdout.length, 101)
  assert.equal(r.stdout, `${'x'.repeat(100)}…`)
})

test('工具表加载期：写入/导出类子命令直接拒绝', () => {
  const bad = (args: string[], name = 'bad.tool') => () => load({ tools: [tool({ name, args })] })
  // 批量导出/落盘：整份资料被搬出平台，越权面最大
  assert.throws(bad(['doc', '+export', '--node', '{{node}}']), /写入动作 \+export/)
  assert.throws(bad(['drive', '+download', '--node', '{{node}}']), /写入动作 \+download/)
  assert.throws(bad(['im', '+messages-send', '--chat-id', '{{chatId}}']), /写入动作 \+messages-send/)
  // 无限翻页与免确认
  assert.throws(bad(['task', '+get-my-tasks', '--as', 'user', '--page-all']), /批量\/免确认旗标 --page-all/)
  assert.throws(bad(['im', '+chat-list', '--as', 'user', '--yes']), /批量\/免确认旗标 --yes/)
  // 邮箱整域不给
  assert.throws(bad(['mail', '+list']), /不开放的域：mail/)
})

test('工具表加载期：占位符写法不合法就报错（renderArgs 认不出会原样进 argv）', () => {
  assert.throws(
    () => load({ tools: [tool({ args: ['docs', '+fetch', '--doc', '{{doc-url}}'] })] }),
    /占位符不合法：\{\{doc-url\}\}/,
  )
  assert.throws(() => load({ tools: [tool({ args: ['docs', '+fetch', '--doc', '{{ 参数 }}'] })] }), /占位符不合法/)
})

test('工具表加载期：工具重名直接失败，不静默后一个覆盖前一个', () => {
  assert.throws(
    () => load({ tools: [tool({ name: 'dup.tool' }), tool({ name: 'dup.tool' })] }),
    /查询工具重名：dup\.tool/,
  )
})
