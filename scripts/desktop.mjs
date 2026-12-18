import { copyFile, mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import builder from 'electron-builder'

const { build, Platform, Arch } = builder
const target = process.argv[2]
const mac = target === 'mac'
if (!(mac ? process.platform === 'darwin' : target === 'win' && process.platform === 'win32')) {
  throw new Error('Use desktop:win on Windows or desktop:mac on macOS.')
}
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const electronVersion = pkg.devDependencies.electron
const output = resolve('release', 'desktop')
await mkdir('.cache', { recursive: true })
// The packager reads a clean allowlist, not the checkout or a user profile.
// Vite bundles all renderer dependencies. The main process uses only built-ins.
const app = await mkdtemp(resolve('.cache/desktop-'))
const files = [
  'desktop/main.cjs', 'dist/index.html', 'dist/favicon.svg',
  'local-account/auth.css', 'local-account/auth.html', 'local-account/auth.js',
  'local-account/account.mjs', 'local-account/server.mjs',
]
for (const name of await readdir('dist/assets')) {
  if (/^[\w-]+\.(?:js|css|woff2)$/.test(name)) files.push('dist/assets/' + name)
}
for (const path of files) {
  await mkdir(join(app, path, '..'), { recursive: true })
  await copyFile(path, join(app, path))
}
const { version, description, author } = pkg
await writeFile(join(app, 'package.json'), JSON.stringify({
  name: 'mathdraft', productName: 'MathDraft', version, description, author, main: 'desktop/main.cjs',
  dependencies: {}, packageManager: pkg.packageManager,
}))
const artifact = mac ? `MathDraft-${version}-macOS-universal.dmg` : `MathDraft-${version}-Windows-x64-Setup.exe`
const downloadDir = resolve('.cache/electron-downloads')
const cachedWindows = !mac && existsSync(join(downloadDir, `electron-v${electronVersion}-win32-x64.zip`))
await build({
  projectDir: app,
  targets: mac ? Platform.MAC.createTarget(['dmg'], Arch.universal) : Platform.WINDOWS.createTarget(['nsis'], Arch.x64),
  publish: 'never',
  config: {
    appId: 'io.github.wei20011014.mathdraft',
    productName: 'MathDraft', electronVersion,
    directories: { output, buildResources: resolve('desktop/icons') },
    files: ['dist/**', 'desktop/main.cjs', 'local-account/**', '!node_modules/**'],
    ...(cachedWindows ? { electronDist: downloadDir } : {}),
    artifactName: artifact, asar: true, npmRebuild: false,
    extraResources: [
      { from: resolve('release/THIRD-PARTY-NOTICES.txt'), to: 'THIRD-PARTY-NOTICES.txt' },
      { from: resolve('release/MathDraft-QFT.json'), to: 'examples/MathDraft-QFT.json' },
    ],
    win: { icon: resolve('desktop/icons/icon.ico') },
    nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, differentialPackage: false },
    mac: {
      icon: resolve('desktop/icons/icon.icns'), category: 'public.app-category.education',
      identity: '-', hardenedRuntime: false, notarize: false,
    },
  },
})
const executable = mac ? 'mac-universal/MathDraft.app/Contents/MacOS/MathDraft' : 'win-unpacked/MathDraft.exe'
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
const run = spawnSync(join(output, executable), ['--smoke-test'], {
  env, timeout: 60000, windowsHide: true, stdio: 'inherit',
})
if (run.error || run.status !== 0) throw run.error || new Error('Desktop smoke test failed: ' + run.status)
const sha = createHash('sha256').update(await readFile(join(output, artifact))).digest('hex')
await writeFile(join(output, artifact + '.sha256'), sha + '  ' + artifact + '\n')
console.log('Verified ' + artifact + ' · SHA256 ' + sha)
