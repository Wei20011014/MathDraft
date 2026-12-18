import { mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, sep } from 'node:path'

const licenseFile = /^(?:(?:third[-_ ]party[-_ ])?(?:licen[cs]es?|notices?)|copyright|copying)(?:[._ -][\w.-]+)*$/i

// Resolve from the importing package, including pnpm's nested node_modules.
// Some packages hide package.json from require.resolve() via their exports.
// Never fall back to a globally installed or unrelated parent package.
async function resolvePackage(parent, name, modules) {
  const localRequire = createRequire(join(parent, 'package.json'))
  for (const dir of localRequire.resolve.paths(name) ?? []) {
    if (dir !== modules && !dir.startsWith(modules + sep)) continue
    try {
      return dirname(await realpath(join(dir, name, 'package.json')))
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
}

async function productionPackages(root) {
  const modules = join(root, 'node_modules')
  const visited = new Map()
  async function visit(dir) {
    if (visited.has(dir)) return
    const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))
    visited.set(dir, pkg)
    const dependencies = { ...pkg.dependencies, ...pkg.optionalDependencies, ...pkg.peerDependencies }
    for (const name of Object.keys(dependencies)) {
      const child = await resolvePackage(dir, name, modules)
      if (child) await visit(child)
      else if (!pkg.optionalDependencies?.[name] && !pkg.peerDependenciesMeta?.[name]?.optional) {
        throw new Error('Missing production dependency ' + name + ' of ' + pkg.name)
      }
    }
  }
  await visit(root)
  visited.delete(root)
  return visited
}

async function notice(path) {
  const text = (await readFile(path, 'utf8')).replace(/\r\n/g, '\n').trim()
  if (!text) throw new Error('Empty third-party notice in ' + path)
  return text
}

async function fontNotice(root, mathlive) {
  // The font attribution and reserved names come from the name tables of
  // MathLive's KaTeX WOFF2 files. The license body is the English original
  // from https://openfontlicense.org/documents/OFL.txt, kept for offline builds.
  const text = await notice(join(root, 'desktop/licenses/KaTeX-OFL.txt'))
  const files = (await readdir(join(mathlive, 'fonts'))).filter(name => name.endsWith('.woff2')).sort()
  const reserved = new Set(text.match(/\bKaTeX_\w+/g))
  if (!files.length || !text.includes('SIL OPEN FONT LICENSE Version 1.1')) {
    throw new Error('Missing MathLive fonts or SIL Open Font License')
  }
  for (const name of files) {
    if (!reserved.has(name.split('-')[0])) throw new Error('Review the font attribution for ' + name)
  }
  return ['KaTeX fonts supplied with MathLive (OFL-1.1)', files.join('\n'), text].join('\n\n')
}

export async function writeNotices() {
  const root = await realpath(new URL('../', import.meta.url))
  const packages = await productionPackages(root)
  const sections = new Set()
  for (const [dir, pkg] of packages) {
    const label = pkg.name + '@' + pkg.version
    const entries = await readdir(dir, { withFileTypes: true })
    const names = entries.filter(entry => entry.isFile() && licenseFile.test(entry.name)).map(entry => entry.name).sort()
    if (!names.length) throw new Error('Missing license text for ' + label)
    const parts = [label]
    for (const name of names) {
      parts.push(name + '\n\n' + await notice(join(dir, name)))
    }
    sections.add(parts.join('\n\n'))
    if (pkg.name === 'mathlive') sections.add(await fontNotice(root, dir))
  }
  const header = 'MathDraft\nThird-party notices for application dependencies and bundled fonts'
  const contents = [header, ...Array.from(sections).sort()].join('\n\n' + '='.repeat(72) + '\n\n') + '\n'
  await mkdir(join(root, 'release'), { recursive: true })
  await writeFile(join(root, 'release/THIRD-PARTY-NOTICES.txt'), contents)
  return contents
}

if (import.meta.main) await writeNotices()
