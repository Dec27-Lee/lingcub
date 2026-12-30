/**
 * 私聊体检：近 N 小时飞书入站消息，逐条查「有没有出站响应」，并给出时延分布。
 *
 * 存在的理由：每次上线都靠「注入一条事件 + 看日志」验证，验证的是链路通不通，
 * 不是「用户发一句话到底有没有人管」。用户体感的问题（石沉大海、7 分钟才回）在
 * 那种验证里看不见。这个脚本只读数据库，可反复跑。
 *
 * 用法：node scripts/audit-replies.mjs [小时数，默认 24]
 */

import { DatabaseSync } from 'node:sqlite'

const hours = Number(process.argv[2] ?? 24)
const since = new Date(Date.now() - hours * 3600_000).toISOString()
const db = new DatabaseSync('data/lingcub.db')
db.exec('pragma busy_timeout=5000')

const inbound = db
  .prepare(
    `select json_extract(payload,'$.id') id,
            json_extract(payload,'$.source') source,
            json_extract(payload,'$.text') text,
            json_extract(payload,'$.channel.kind') kind,
            at
       from event_log
      where kind='message.received'
        and json_extract(payload,'$.source') like 'source-feishu%'
        and at >= ?
      order by at`,
  )
  .all(since)

const responded = []
const silent = []
for (const m of inbound) {
  const decided = db
    .prepare(
      `select at, json_extract(payload,'$.route.intent') intent,
              json_extract(payload,'$.route.source') rsource,
              json_extract(payload,'$.decision.targets') targets
         from event_log
        where kind='distribution.decided' and payload like ?
        order by seq limit 1`,
    )
    .get(`%${m.id}%`)
  const out = db
    .prepare("select status, created_at, substr(action,1,120) a from outbox where dedupe_key like ? and status='done' order by id limit 1")
    .get(`%${m.id}%`)
  const row = { ...m, intent: decided?.intent ?? null, routeSource: decided?.rsource ?? null, out }
  if (out) {
    responded.push({ ...row, latencyMs: new Date(out.created_at).getTime() - new Date(m.at).getTime() })
  } else {
    silent.push(row)
  }
}

const pct = (arr, p) => (arr.length ? arr.slice().sort((a, b) => a - b)[Math.min(arr.length - 1, Math.floor(arr.length * p))] : 0)
const lat = responded.map((r) => r.latencyMs)
const sec = (ms) => `${Math.round(ms / 1000)}s`

console.log(`近 ${hours} 小时飞书入站 ${inbound.length} 条`)
console.log(`  有出站响应 ${responded.length}${lat.length ? `（中位 ${sec(pct(lat, 0.5))} / P90 ${sec(pct(lat, 0.9))} / 最慢 ${sec(Math.max(...lat))}）` : ''}`)
console.log(`  无任何出站 ${silent.length}`)

if (silent.length) {
  console.log('\n无响应的消息：')
  for (const s of silent) {
    const why = s.intent ? `判 ${s.intent}（${s.routeSource ?? '-'}）但没发出去` : '连分发决策都没有（入站后没被消费）'
    console.log(`  ${s.at}  ${s.kind ?? '-'}  「${String(s.text ?? '').replace(/\s+/g, ' ').slice(0, 40)}」  → ${why}`)
  }
}

const slow = responded.filter((r) => r.latencyMs > 60_000)
if (slow.length) {
  console.log('\n超过 60 秒才回的：')
  for (const s of slow) console.log(`  ${s.at}  用时 ${sec(s.latencyMs)}  「${String(s.text ?? '').replace(/\s+/g, ' ').slice(0, 40)}」`)
}

const dead = db
  .prepare("select subscriber, kind, count(*) n from deliveries where status='dead' and updated_at >= ? group by subscriber, kind order by n desc")
  .all(since)
if (dead.length) {
  console.log('\n期间死信（按订阅）：')
  for (const d of dead) console.log(`  ${d.n}  ${d.subscriber} / ${d.kind}`)
}

db.close()
