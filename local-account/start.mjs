import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { createAccountServer } from './server.mjs'

const webDir = fileURLToPath(new URL('../dist/', import.meta.url))
const dataDir = join(homedir(), '.mathdraft-local')
const address = 'http://127.0.0.1:5174/'
try {
  const page = readFileSync(join(webDir, 'index.html'), 'utf8')
  const bundle = page.match(/src="\.\/(assets\/[A-Za-z0-9_-]+\.js)"/)?.[1]
  if (!bundle || !readFileSync(join(webDir, bundle), 'utf8').includes('mathdraft-account')) {
    throw new Error('账号版前端未构建，请重新解压完整的试用包，或在源码目录运行 pnpm build。')
  }
  const server = createAccountServer({ dataDir, webDir })
  server.on('error', e => {
    console.error(e.code === 'EADDRINUSE' ? '端口 5174 已在使用。若已启动墨算，请返回原窗口。' : '未能启动本机服务。')
    process.exitCode = 1
  })
  server.listen(5174, '127.0.0.1', () => {
    console.log('墨算 MathDraft · 本机账号版\n请在浏览器中打开 ' + address + '\n请保留此窗口。按 Ctrl+C 停止服务。')
  })
} catch (error) {
  console.error(error.code === 'ENOENT' ? '缺少运行文件，请完整解压试用包或先运行 pnpm build。' : error.message)
  process.exitCode = 1
}
