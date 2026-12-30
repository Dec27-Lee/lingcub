import assert from 'node:assert/strict'
import { test } from 'node:test'

import { desktopEntry, lnkCommand, shortcutSpecs } from '../../../scripts/install-app-shortcuts.mjs'

/**
 * 快捷方式安装器：只验**生成的数据**（写到哪、指向谁、命令长什么样），
 * 不真写盘——它动的是用户桌面，属于有副作用的操作。
 */

test('快捷方式：Windows 装桌面 + 开始菜单两处，指向无控制台的 .vbs', () => {
  const spec = shortcutSpecs('E:\\repo', {
    platform: 'win32',
    home: 'C:\\Users\\x',
    appData: 'C:\\Users\\x\\AppData\\Roaming',
    desktopDir: 'D:\\Desktop',
  })
  assert.equal(spec.kind, 'lnk')
  assert.deepEqual(spec.targets, [
    'C:\\Users\\x\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\幺幺零 Lingcub.lnk',
    'D:\\Desktop\\幺幺零 Lingcub.lnk',
  ])
  assert.ok(
    spec.targetPath.endsWith('lingcub-ui.vbs'),
    '不能指向 .cmd：双击 .cmd 会闪一个控制台黑窗口，用户看到的是终端不是应用',
  )
  assert.equal(spec.workingDir, 'E:\\repo', '工作目录必须是项目根，否则相对路径全断')
})

test('快捷方式：桌面被重定向时按传入的真实目录写，不硬编码 ~/Desktop', () => {
  // 本机桌面在 E:\\Users_E\\桌面，写 C:\\Users\\x\\Desktop 会落到一个不存在的位置
  const spec = shortcutSpecs('/repo', { platform: 'win32', desktopDir: 'E:\\Users_E\\桌面' })
  assert.ok(spec.targets.some((f: string) => f.startsWith('E:\\Users_E\\桌面')), '要用真实桌面目录')
  assert.ok(!spec.targets.some((f: string) => f.startsWith('C:\\Users\\') && f.includes('Desktop')), '不能写死 ~/Desktop')
})

test('快捷方式：lnk 命令设了目标、工作目录、说明，路径中的单引号要转义', () => {
  const spec = shortcutSpecs("E:\\o'brien", {
    platform: 'win32',
    home: 'C:\\Users\\x',
    appData: 'C:\\Users\\x\\AppData\\Roaming',
  })
  const cmd = lnkCommand(spec)
  assert.ok(cmd.includes('WScript.Shell'), '要经 COM 写 .lnk')
  assert.ok(cmd.includes("$s.TargetPath = 'E:\\o''brien\\lingcub-ui.vbs'"), "单引号要转义成 ''，否则 PowerShell 语法断")
  assert.ok(cmd.includes('$s.WorkingDirectory'))
  assert.ok(cmd.includes('$s.Description'))
  assert.equal(spec.targets.filter((f) => cmd.includes(f)).length, spec.targets.length, '每个目标都要写一条')
})

test('快捷方式：Linux 写 .desktop，Terminal=false 且 Exec 指向 launch-ui.sh', () => {
  const spec = shortcutSpecs('/repo', { platform: 'linux', home: '/home/x' })
  assert.equal(spec.kind, 'desktop')
  assert.ok(spec.targets[0]?.endsWith('.desktop'))
  const body = desktopEntry(spec)
  assert.ok(body.includes('Terminal=false'), '不能开终端窗口')
  assert.ok(body.includes('/repo/scripts/launch-ui.sh'), '要指向入口脚本')
  assert.ok(body.startsWith('[Desktop Entry]'))
})

test('快捷方式：macOS 写 .command，双击由终端执行入口脚本', () => {
  const spec = shortcutSpecs('/repo', { platform: 'darwin', home: '/Users/x' })
  assert.equal(spec.kind, 'command')
  assert.ok(spec.targets[0]?.endsWith('.command'))
  assert.ok(spec.script.endsWith('scripts/launch-ui.sh'))
})
