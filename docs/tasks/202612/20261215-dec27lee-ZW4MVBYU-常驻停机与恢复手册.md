# 20261215-dec27lee-ZW4MVBYU 常驻停机与恢复手册

- **任务 ID**：20261215-dec27lee-ZW4MVBYU
- **任务名**：常驻停机与恢复手册
- **创建人**：Dec27-Lee
- **创建时间**：2026-12-15 10:06:00
- **最后更新人**：Dec27-Lee
- **更新时间**：2026-12-15 10:06:00
- **相关材料**：
  - [任务索引](../INDEX.md)

## 需求描述

把「暂停 / 恢复幺幺零后台自动化」的完整链路写进运行手册。触发场景：需要临时或长期停掉常驻调度，
只停 `dist/main.js run` 会被看门狗 5 秒内拉起；自启、live 钩子、CC Switch 钩子三处不一起处理，
会出现「停了还在跑」「重启又回来」「每次 Stop 起一个必失败的 node」三类残留。

2026-12-15 已按本条实际执行过一次：停看门狗进程树、卸 Startup 自启、清 `~/.claude/settings.json`
与 `~/.cc-switch/cc-switch.db` 的 5 条钩子（cc-switch 退出后写库）。本次只补文档，不改代码。

## 技术设计

- 落点：[`docs/runtime/sessions-and-windows.md`](../runtime/sessions-and-windows.md) 新增
  「停机与恢复」章节（插入为 §9，原「明确不做」顺延为 §10）。
- 内容边界：链路图、暂停三步（树杀 / 卸自启 / 清钩子）、恢复命令、停机缺口、双向判据。
  不写本次排查过程与具体 pid。
- 索引：`docs/README.md` 路由表加一行；`docs/runtime/README.md` 的阅读目标补一句。
- 事实来源（代码落点）：
  - `src/kernel/runtime.ts:85` 单实例锁；`:626-634` 重启请求；`:700-706` `RESTART_EXIT_CODE=75`。
  - `scripts/supervise.mjs:30-49` 退出码语义与退避；`:83-109` 拉起循环。
  - `scripts/install-autostart.mjs:36-45` Windows Startup `.vbs`；`:97-105` 卸载只删文件。
  - `src/plugin-kit/cc-switch.ts:8-17` CC Switch 结构与「运行中不能写库」；`:163-201` 备份 + 事务写库。
  - `src/main.ts:232-258` 同步 CC Switch；`:113-211` `hook install`。

## 实施计划

### 第 1 轮（2026-12-15）

- 新增本节任务文档并登记 `docs/tasks/INDEX.md`。
- `docs/runtime/sessions-and-windows.md`：新增 §9「停机与恢复（暂停后台自动化）」，原 §9 改为 §10。
- `docs/README.md`、`docs/runtime/README.md`：补检索入口。
- 验证：`pnpm docs:check`（链接、台账字段、INDEX 长度）；逐条核对命令与上述代码落点。
- 结论：纯文档变更，不涉及构建与全量测试。
