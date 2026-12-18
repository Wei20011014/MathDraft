import { readFile, readdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { zipSync, unzipSync } from 'fflate'

// Ship only runtime files. Neither an existing account nor development
// checkouts, configuration, drafts or QA fixtures belong in this archive.
const files = {}
async function include(source, name = source) {
  const data = await readFile(source)
  files[name] = name.endsWith('.command') ? [data, { os: 3, attrs: 0o100755 << 16 }] : data
}
for (const name of ['account.mjs', 'server.mjs', 'start.mjs', 'auth.js', 'auth.css', 'auth.html']) {
  await include('local-account/' + name)
}
await include('local-account/README.md', 'README.md')
await include('release/MathDraft-快捷符号.md', 'MathDraft-快捷符号.md')
await include('release/THIRD-PARTY-NOTICES.txt', 'THIRD-PARTY-NOTICES.txt')
await include('启动墨算账号版.cmd')
await include('Start-MathDraft.command')
await include('dist/index.html')
await include('dist/favicon.svg')
// The build inlines fonts. A developer may also have run the optional assets script.
for (const dir of ['assets', 'fonts']) {
  if (dir === 'fonts' && !(await readdir('dist')).includes('fonts')) continue
  for (const name of await readdir('dist/' + dir)) {
    if (/^[\w-]+\.(?:js|css|woff2)$/.test(name)) await include('dist/' + dir + '/' + name)
  }
}
const { dependencies } = JSON.parse(await readFile('package.json', 'utf8'))
for (const dependency of Object.keys(dependencies)) {
  const dir = 'node_modules/' + dependency
  const license = (await readdir(dir)).find(name => /^LICENSE(\.md|\.txt)?$/i.test(name))
  if (license) await include(dir + '/' + license, 'licenses/' + dependency.replace('/', '-') + '.txt')
}
const output = 'release/MathDraft-Local.zip'
await writeFile(output, zipSync(files, { level: 8 }))
const extracted = unzipSync(await readFile(output))
for (const [name, entry] of Object.entries(files)) {
  assert.ok(Buffer.from(extracted[name]).equals(Array.isArray(entry) ? entry[0] : entry), name)
}
console.log(output + ' · ' + Object.keys(files).length + ' files verified')
