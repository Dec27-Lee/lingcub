/**
 * 配置字段按插件归属分组：配置页的「一个插件一页」靠它。
 *
 * 归属规则（字段路径 → owner）：
 * - 首段是 sources/channels/classifiers/scenarios → 第二段是段名，用 `sections[首段][段名]` 换插件 id；
 *   查不到插件 id（段里没写 plugin、或名字对不上）就落回 core——字段不丢，也不抛错；
 * - executor_policies.* 整片跳过：执行器策略属于平台事实，不上页面；
 * - 其余字段一律归 core。
 *
 * 纯函数：不读文件、不碰网络、不依赖 process；同样的输入给同样的输出。
 */

import type { ConfigField } from '../kernel/config-schema.ts'

export interface ConfigOwnerView {
  /** `'core'` 或插件 id（如 `scenario-analysis`） */
  owner: string
  /** 菜单上的中文名（`'通用配置'` / `'分析'` / `'飞书消息'`…） */
  label: string
  /** 配置段前缀（`'core'` / `'scenarios.analysis'` / `'sources.feishu-im'`） */
  segment: string
  fields: ConfigField[]
}

/** 各配置段「段名 → 插件 id」。内核 config-alias 解析出的是插件 id，这里要的是段到插件的映射。 */
export interface ConfigSectionOwners {
  sources: Record<string, string>
  channels: Record<string, string>
  classifiers: Record<string, string>
  scenarios: Record<string, string>
}

/** 常见插件 id 的中文名。没登记的 id 退化成去掉类型前缀的英文名。 */
export const PLUGIN_LABELS: Record<string, string> = {
  'scenario-analysis': '分析',
  'scenario-console': '控制台',
  'scenario-focus-dm': '重点私聊',
  'scenario-relay': '中继',
  'scenario-distribution': '分发',
  'scenario-doc-todos': '文档待办',
  'scenario-doc-output': '文档输出',
  'scenario-consult': '咨询',
  'scenario-session-post': '会话投递',
  'classifier-llm': '意图分类',
  'channel-feishu': '飞书频道',
  'channel-dingtalk': '钉钉频道',
  'source-feishu-im': '飞书消息',
  'source-dingtalk': '钉钉消息',
  'source-dingtalk-at': '钉钉 @我',
  'source-dingtalk-group': '钉钉群',
  'source-dingtalk-sent': '钉钉自发',
  'source-feishu-card': '飞书卡片',
  'source-feishu-card-v2': '飞书卡片 v2',
  'channel-feishu-webhook': '飞书 Webhook',
  'scenario-session-ready': '会话就绪',
  'scenario-session-result': '会话结果',
  'scenario-dev-dispatch': '派工',
  'scenario-dingtalk-feishu-relay': '钉钉转飞书',
  'executor-claude': 'claude 执行器',
  'executor-claude-v2': 'claude 执行器 v2',
  'executor-dsh': 'dsh 执行器',
  'executor-dsh-v2': 'dsh 执行器 v2',
  'capability-ai': 'AI 能力',
  'capability-query': '查询能力',
  'capability-media': '媒体能力',
  'capability-doc-feishu': '飞书文档能力',
  'capability-doc-memory': '文档记忆能力',
}

export const CORE_OWNER = 'core'
export const CORE_LABEL = '通用配置'

/** 首段落在这四个里，第二段才是段名。 */
const SECTION_KEYS = ['sources', 'channels', 'classifiers', 'scenarios'] as const
type SectionKey = (typeof SECTION_KEYS)[number]

/** 插件 id 的类型前缀：没登记中文名时，去掉它当兜底名字（`source-dingtalk-at` → `dingtalk-at`）。 */
const ID_PREFIX = /^(?:source|channel|classifier|scenario|executor|capability)-/

/** 整片跳过的路径前缀：执行器策略是平台事实，页面上不给改。 */
const SKIP_PREFIX = 'executor_policies.'

function isSectionKey(key: string): key is SectionKey {
  return (SECTION_KEYS as readonly string[]).includes(key)
}

/** 归属的中文名：core 固定「通用配置」，插件 id 先查表，查不到就去前缀。 */
export function pluginLabel(owner: string): string {
  if (owner === CORE_OWNER) return CORE_LABEL
  return PLUGIN_LABELS[owner] ?? owner.replace(ID_PREFIX, '')
}

/** core 永远第一；其余按中文名，同名的按插件 id。 */
function compareViews(a: ConfigOwnerView, b: ConfigOwnerView): number {
  if (a.owner === b.owner) return 0
  if (a.owner === CORE_OWNER) return -1
  if (b.owner === CORE_OWNER) return 1
  const byLabel = a.label.localeCompare(b.label, 'zh-CN')
  return byLabel !== 0 ? byLabel : a.owner.localeCompare(b.owner)
}

/**
 * 把字段表按插件归属分组，供配置菜单按插件出页。
 * @param fields `describeConfig()` 展开出来的字段（顺序即页面上的字段顺序）
 * @param sections 各配置段的「段名 → 插件 id」
 */
export function configOwnerViews(
  fields: readonly ConfigField[],
  sections: ConfigSectionOwners,
): ConfigOwnerView[] {
  const views = new Map<string, ConfigOwnerView>()

  const put = (owner: string, segment: string, field: ConfigField): void => {
    const view = views.get(owner)
    if (view) {
      view.fields.push({ ...field, owner })
      return
    }
    views.set(owner, { owner, label: pluginLabel(owner), segment, fields: [{ ...field, owner }] })
  }

  for (const field of fields) {
    if (field.path === SKIP_PREFIX.slice(0, -1) || field.path.startsWith(SKIP_PREFIX)) continue
    const [head = '', name] = field.path.split('.')
    const pluginId = isSectionKey(head) && name !== undefined ? sections[head][name] : undefined
    if (pluginId !== undefined && pluginId !== '') {
      put(pluginId, `${head}.${name}`, field)
      continue
    }
    put(CORE_OWNER, CORE_OWNER, field)
  }

  return [...views.values()].sort(compareViews)
}
