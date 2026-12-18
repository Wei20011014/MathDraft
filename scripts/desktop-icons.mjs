// Run with Node 22.2+ from any directory. No browser or platform tools needed.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { crc32, deflateSync } from 'node:zlib'

const svg = await readFile(new URL('../public/favicon.svg', import.meta.url), 'utf8')
const output = new URL('../desktop/icons/', import.meta.url)

// Rasterize the two primitives in our favicon. Fail on a different path grammar
// rather than silently packaging an outdated logo.
const rect = svg.match(/<rect width="64" height="64" rx="(\d+)" fill="#([a-f\d]{6})"/i)
const stroke = svg.match(/<path d="M(\d+) (\d+)H(\d+)l(\d+) (\d+)(-\d+) (\d+)h(\d+)" fill="none" stroke="#fff" stroke-width="(\d+)" stroke-linecap="round" stroke-linejoin="round"/)
if (!rect || !stroke) throw new Error('Update the desktop icon renderer for the new favicon.svg geometry.')
const radius = Number(rect[1])
const green = Buffer.from(rect[2], 'hex')
const [x, y, left, dx, dy, dx2, dy2, width, weight] = stroke.slice(1).map(Number)
const mid = left + dx, bottom = y + dy + dy2, end = mid + dx2
const points = [[x, y], [left, y], [mid, y + dy], [end, bottom], [end + width, bottom]]
const segments = points.slice(1).map(([x, y], i) => {
  const [a, b] = points[i]
  return { a, b, u: x - a, v: y - b, length2: (x - a) ** 2 + (y - b) ** 2 }
})

function background(px, py) {
  const a = Math.abs(px - 32) - (32 - radius)
  const b = Math.abs(py - 32) - (32 - radius)
  return Math.sqrt(Math.max(0, a) ** 2 + Math.max(0, b) ** 2) + Math.min(0, Math.max(a, b)) - radius
}

// Distance to the closest segment gives both round caps and round joins.
function sigma(px, py) {
  let nearest = Infinity
  for (const { a, b, u, v, length2 } of segments) {
    const t = Math.max(0, Math.min(1, ((px - a) * u + (py - b) * v) / length2))
    nearest = Math.min(nearest, (px - a - t * u) ** 2 + (py - b - t * v) ** 2)
  }
  return Math.sqrt(nearest) - weight / 2
}

// Supersample only pixels intersecting an edge.
function coverage(distance, px, py, step) {
  const d = distance(px + step / 2, py + step / 2)
  if (Math.abs(d) > step * Math.SQRT1_2) return Number(d < 0)
  let hits = 0
  for (let sy = 0.5; sy < 8; sy++) {
    for (let sx = 0.5; sx < 8; sx++) {
      if (distance(px + sx * step / 8, py + sy * step / 8) <= 0) hits++
    }
  }
  return hits / 64
}

function be32(value) {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32BE(value)
  return bytes
}

function pngChunk(tag, data) {
  const chunk = Buffer.concat([Buffer.from(tag), data])
  return Buffer.concat([be32(data.length), chunk, be32(crc32(chunk))])
}

function png(size) {
  const step = 64 / size
  const stride = 1 + 4 * size // PNG scanlines start with a zero filter byte.
  const pixels = Buffer.alloc(stride * size)
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const offset = row * stride + 1 + col * 4
      const opacity = coverage(background, col * step, row * step, step)
      if (!opacity) continue
      const white = coverage(sigma, col * step, row * step, step)
      for (let c = 0; c < 3; c++) pixels[offset + c] = Math.round(green[c] + white * (255 - green[c]))
      pixels[offset + 3] = Math.round(opacity * 255)
    }
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    pngChunk('IHDR', Buffer.concat([be32(size), be32(size), Buffer.from([8, 6, 0, 0, 0])])),
    pngChunk('IDAT', deflateSync(pixels, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

const windows = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
const mac = { icp4: 16, icp5: 32, icp6: 64, ic07: 128, ic08: 256, ic09: 512, ic10: 1024,
  ic11: 32, ic12: 64, ic13: 256, ic14: 512 } // Additional Retina representations.
const sizes = new Set([...windows, ...Object.values(mac)])
const images = new Map(Array.from(sizes, size => [size, png(size)]))

const directory = Buffer.alloc(6 + 16 * windows.length)
directory.writeUInt16LE(1, 2)
directory.writeUInt16LE(windows.length, 4)
let offset = directory.length
const entries = windows.map((size, index) => {
  const image = images.get(size)
  const pos = 6 + 16 * index
  directory[pos] = directory[pos + 1] = size === 256 ? 0 : size
  directory.writeUInt16LE(1, pos + 4)
  directory.writeUInt16LE(32, pos + 6)
  directory.writeUInt32LE(image.length, pos + 8)
  directory.writeUInt32LE(offset, pos + 12)
  offset += image.length
  return image
})
const records = Buffer.concat(Object.entries(mac).map(([tag, size]) => {
  const image = images.get(size)
  return Buffer.concat([Buffer.from(tag), be32(8 + image.length), image])
}))

await mkdir(output, { recursive: true })
await writeFile(new URL('icon.ico', output), Buffer.concat([directory, ...entries]))
await writeFile(new URL('icon.icns', output), Buffer.concat([Buffer.from('icns'), be32(8 + records.length), records]))
