/**
 * 桌面/开始菜单快捷方式安装器（默认预演，加 --apply 才写盘；--uninstall 卸载）。
 *
 * 为什么不往桌面放 `.cmd`：双击 .cmd 会闪一个控制台黑窗口，用户看到的是「一个终端」而不是
 * 「一个应用」。所以快捷方式指向根目录的 `lingcub-ui.vbs`——wscript 以窗口样式 0 拉起
 * `scripts/launch-ui.mjs`，全程无控制台，之后 launch-ui 会开出浏览器 `--app` 窗口。
 *
 * 只装用户级位置（桌面 + 当前用户开始菜单），不需要管理员。
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { homedir } from 'node:os'
import { dirname, join, posix, resolve, win32 } from 'node:path'
import { fileURLToPath } from 'node:url'

const MARK = '"@yue/lingcub"'
export const SHORTCUT_NAME = '幺幺零 Lingcub'

export function findRoot(start) {
  let dir = start
  for (;;) {
    const pkg = resolve(dir, 'package.json')
    if (existsSync(pkg) && readFileSync(pkg, 'utf8').includes(MARK)) return dir
    const up = resolve(dir, '..')
    if (up === dir) throw new Error('找不到项目根')
    dir = up
  }
}

/**
 * 快捷方式该写到哪、指向什么。纯数据，方便测试（不碰注册表、不碰 COM）。
 *
 * Windows 用 `.lnk`（COM 写入），Linux 用 `.desktop`（纯文本），macOS 用 `.command`。
 * 桌面目录由 `desktopDir` 传进来：Windows 上桌面可能被重定向（本机就是 `E:\Users_E\桌面`），
 * 硬编码 `~/Desktop` 会把快捷方式写到不存在的位置。
 */
export function shortcutSpecs(root, opts = {}) {
  const home = opts.home ?? homedir()
  const platform = opts.platform ?? process.platform
  const appData = opts.appData ?? process.env.APPDATA ?? join(home, 'AppData/Roaming')
  const desktopDir = opts.desktopDir ?? join(home, 'Desktop')
  const name = opts.name ?? SHORTCUT_NAME
  // 拼路径必须按目标平台的分隔符：在 Windows 上生成 Linux 规格会得到 "\home\x\.local" 这种废路径
  const p = platform === 'win32' ? win32 : posix

  if (platform === 'win32') {
    const startMenu = p.join(appData, 'Microsoft/Windows/Start Menu/Programs')
    return {
      kind: 'lnk',
      targets: [p.join(startMenu, `${name}.lnk`), p.join(desktopDir, `${name}.lnk`)],
      // 双击 .vbs 由 wscript 承载，不弹控制台
      targetPath: p.join(root, 'lingcub-ui.vbs'),
      workingDir: root,
      description: '打开幺幺零 Lingcub 面板（复用已跑实例，没有就起一个）',
    }
  }

  if (platform === 'darwin') {
    return {
      kind: 'command',
      targets: [p.join(home, 'Applications', `${name}.command`)],
      script: p.join(root, 'scripts', 'launch-ui.sh'),
    }
  }

  return {
    kind: 'desktop',
    targets: [p.join(home, '.local/share/applications', 'lingcub-ui.desktop')],
    script: p.join(root, 'scripts', 'launch-ui.sh'),
  }
}

/** Linux 的 .desktop 正文。 */
export function desktopEntry(spec, name = SHORTCUT_NAME) {
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Version=1.0',
    `Name=${name}`,
    'Comment=打开本机配置与运行面板（复用已跑实例）',
    'Terminal=false',
    'Categories=Development;',
    `Exec=sh -c 'exec "${spec.script}"'`,
    '',
  ].join('\n')
}

/** macOS 的 .command 正文（双击由 Terminal 执行）。 */
export function commandStub(spec) {
  return `#!/bin/sh\nexec "${spec.script}"\n`
}

/** Windows .lnk 的 PowerShell 命令（COM 只能这么写，Node 没有直接接口）。 */
export function lnkCommand(spec, name = SHORTCUT_NAME) {
  const q = (s) => `'${String(s).replaceAll("'", "''")}'`
  const icon = join(spec.workingDir, 'lingcub-ui.ico')
  // 没有图标文件就别设 IconLocation：指向不存在的文件会让系统兜底成空白图标
  const iconLine = existsSync(icon) ? `$s.IconLocation = ${q(icon)}; ` : ''
  const lines = [
    '$ws = New-Object -ComObject WScript.Shell',
    ...spec.targets.map(
      (file) =>
        `$s = $ws.CreateShortcut(${q(file)}); $s.TargetPath = ${q(spec.targetPath)}; ` +
        `$s.WorkingDirectory = ${q(spec.workingDir)}; $s.Description = ${q(spec.description)}; ` +
        `${iconLine}$s.Save()`,
    ),
    `Write-Output ${q(name)}`,
  ]
  return lines.join('; ')
}

/** 真写盘。Windows 走 PowerShell COM，其它平台直接写文本文件。 */
export function applyShortcut(spec, name = SHORTCUT_NAME, exec = spawnSync) {
  if (spec.kind === 'lnk') {
    for (const f of spec.targets) mkdirSync(dirname(f), { recursive: true })
    const r = exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', lnkCommand(spec, name)], {
      encoding: 'utf8',
    })
    if (r.status !== 0) throw new Error(`写快捷方式失败：${r.stderr || r.stdout || r.status}`)
    return
  }
  const body = spec.kind === 'desktop' ? desktopEntry(spec, name) : commandStub(spec)
  for (const f of spec.targets) {
    mkdirSync(dirname(f), { recursive: true })
    writeFileSync(f, body, { encoding: 'utf8', mode: 0o755 })
  }
}

/** 向系统要真实的桌面目录（Windows 桌面可能被重定向到非系统盘）。 */
export function resolveDesktopDir(exec = spawnSync, platform = process.platform, home = homedir()) {
  if (platform !== 'win32') return join(home, 'Desktop')
  const r = exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "[Environment]::GetFolderPath('Desktop')"], {
    encoding: 'utf8',
  })
  const got = typeof r.stdout === 'string' ? r.stdout.trim() : ''
  return got && r.status === 0 ? got : join(home, 'Desktop')
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))

if (isMain) {
  const apply = process.argv.includes('--apply')
  const uninstall = process.argv.includes('--uninstall')
  const out = (s) => process.stdout.write(s + '\n')
  const root = findRoot(process.cwd())
  const spec = shortcutSpecs(root, { desktopDir: resolveDesktopDir() })

  if (uninstall) {
    let removed = 0
    for (const f of spec.targets) {
      if (!existsSync(f)) continue
      if (apply) rmSync(f)
      out(`已删除：${f}`)
      removed++
    }
    if (!removed) out('没有装过任何快捷方式')
  } else {
    for (const f of spec.targets) out(`将写入：${f}`)
    if (spec.kind === 'lnk') out(`指向：${spec.targetPath}`)
    out(apply ? '写入中…' : '预演（没写盘）。确认后加 --apply')
    if (apply) {
      applyShortcut(spec)
      out('已写入。双击桌面上的「幺幺零 Lingcub」即可打开面板。')
    }
  }
}
