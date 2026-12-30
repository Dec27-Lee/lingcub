# desktop 场景说明（case.md）

- **层级目录**：`tests/specs/desktop/`（11 个用例文件，47 条断言）
- **执行真相**：[suite.yaml](suite.yaml)（runner 只读它；本文件给人看）
- **规范**：[../../README.md](../../README.md)

## 1. 这一层管什么

桌面工作台：HTTP 路由、UI 目录与插槽、二级页与主面板共用样式、插件状态、工作站快照、窗口注册表、改配置后重启。

## 2. 不管什么

- 内核逻辑（→ `../kernel/`）
- 前端页面的视觉（无自动化）；配置页策略编辑器的**判定逻辑**在 `settings-policies.test.ts` 里用最小 DOM 桩跑

## 3. 判据来源

- [`docs/runtime/sessions-and-windows.md`](../../../docs/runtime/sessions-and-windows.md)
- [`docs/tasks/202611/20261105-dec27lee-A56T3BP3-桌面端插件插槽.md`](../../../docs/tasks/202611/20261105-dec27lee-A56T3BP3-桌面端插件插槽.md)

## 4. 用例清单

> 首个标题取该用例文件里第一条 `test(...)` 的原文，保证与代码一致；断言数即该文件的 `test(...)` 条数。

| 场景 ID | 层级 | 优先级 | 用例文件 | 断言数 | 首条断言 |
| --- | --- | --- | --- | --- | --- |
| `DESK-UNIT-001` | unit | P1 | `desktop-page.test.ts` | 3 | 桌面壳：占位符与固定菜单区存在 |
| `DESK-E2E-002` | e2e | P1 | `desktop-plugins.test.ts` | 2 | 插件台账：v1/v2 都扫，启用状态与配置一致 |
| `DESK-E2E-003` | e2e | P1 | `desktop-registry.test.ts` | 4 | 登记文件：写入能读回，字段不全时视为没有 |
| `DESK-E2E-004` | e2e | P1 | `desktop-workstation.test.ts` | 1 | 面板：工作站区块与 /api/workstation 可用 |
| `DESK-E2E-005` | e2e | P1 | `runtime.test.ts` | 11 | 单实例锁：第二个进程被拒，释放后可再拿 |
| `DESK-UNIT-006` | unit | P1 | `ui-catalog.test.ts` | 2 | UI 目录：只收启用插件的 nav/slot |
| `DESK-UNIT-007` | unit | P1 | `settings-policies.test.ts` | 4 | 配置页：自动回复策略画成卡片，条件说成人话 |
| `DESK-UNIT-009` | unit | P1 | `theme.test.ts` | 5 | 主题：默认跟随系统，系统是暗就贴暗 |
| `DESK-UNIT-008` | unit | P1 | `plugin-config.test.ts` | 6 | 配置归属：核心字段进 core，排第一 |
| `DESK-UNIT-010` | unit | P1 | `open-window.test.ts` | 7 | 开窗：装了 Chrome 就用无地址栏 --app 窗口 |
| `DESK-UNIT-011` | unit | P1 | `secondary-pages.test.ts` | 5 | 二级页：追踪页引用三层样式与主题脚本，不自己写颜色 |

## 5. 夹具与清理

`startUi` 绑随机端口，用例内 `close`；状态目录用 `mkdtemp`。

## 6. 单跑

```bash
node tests/scripts/run-suite.mjs --case=DESK-UNIT-001   # 一条，产物落 tests/out/<runId>/
node tests/scripts/run-suite.mjs --suite=desktop                  # 本域全部
```
