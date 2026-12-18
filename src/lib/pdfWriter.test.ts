import assert from 'node:assert/strict'
import test from 'node:test'
import { inflateSync } from 'node:zlib'
import { getLanguage, setLanguage } from './i18n.ts'
import { PAGE_HEIGHT, PAGE_WIDTH, PdfWriter, type PdfBookmark, type PdfPage } from './pdfWriter.ts'

// Use one code unit per byte, including arbitrary compressed image data.
function readPdf(bytes: Uint8Array) {
  const file = Buffer.from(bytes).toString('latin1')
  assert.ok(file.startsWith('%PDF-1.7\n%'))
  const xref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(file)?.[1])
  const [marker, range, free, ...rows] = file.slice(xref).split('\n')
  assert.equal(marker, 'xref')
  assert.equal(free, '0000000000 65535 f ')
  const count = Number(range.split(' ')[1])
  assert.ok(file.includes('/Size ' + count + ' /Root '))
  const offsets = [0]
  for (let id = 1; id < count; id++) {
    assert.match(rows[id - 1], /^\d{10} 00000 n $/)
    const offset = parseInt(rows[id - 1], 10)
    assert.ok(file.startsWith(id + ' 0 obj\n', offset))
    offsets.push(offset)
  }
  const object = (id: number) => file.slice(offsets[id], offsets[id + 1] ?? xref)
  const link = (body: string, key: string) => {
    const match = new RegExp('/' + key + ' (\\d+) 0 R').exec(body)
    assert.ok(match, 'Missing /' + key)
    const id = Number(match[1])
    assert.ok(id > 0 && id < count)
    return id
  }
  const title = (body: string) => {
    const match = /\/Title <FEFF([0-9a-f]+)>/i.exec(body)
    assert.ok(match)
    return Buffer.from(match[1], 'hex').swap16().toString('utf16le')
  }
  const trailer = file.slice(xref)
  const catalog = object(link(trailer, 'Root'))
  const outlines = link(catalog, 'Outlines')
  const pages = object(link(catalog, 'Pages'))
  const kids = [...pages.matchAll(/(\d+) 0 R/g)].map(match => Number(match[1]))
  const stream = (id: number) => {
    const body = object(id)
    const length = Number(/\/Length (\d+)/.exec(body)?.[1])
    const start = body.indexOf('\nstream\n') + 8
    assert.ok(body.startsWith('\nendstream\nendobj\n', start + length))
    const data = Buffer.from(body.slice(start, start + length), 'latin1')
    return body.slice(0, start).includes('/FlateDecode') ? inflateSync(data) : data
  }
  return { object, link, title, catalog, outlines, pages, kids, stream, info: object(link(trailer, 'Info')) }
}

test('xref offsets, binary stream lengths, A4 dimensions and per-page resources survive round-trip', () => {
  const writer = new PdfWriter()
  const font = writer.reserve()
  const pixels = Uint8Array.of(0, 0x80, 0xff)
  const image = writer.stream('/Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /Width 1 /Height 1 /BitsPerComponent 8', pixels, false)
  writer.set(font, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  const pages: PdfPage[] = [
    { content: 'q 1 0 0 1 32 40 cm /Im1 Do Q', images: { Im1: image } },
    { content: 'BT /F1 14 Tf 50 700 Td (Test) Tj ET', images: {} },
  ]
  const pdf = readPdf(writer.finish('笔记', pages, [], { F1: font }))
  assert.ok(pdf.pages.includes('/MediaBox [0 0 ' + PAGE_WIDTH + ' ' + PAGE_HEIGHT + ']'))
  assert.equal(pdf.kids.length, 2)
  assert.equal(pdf.link(pdf.object(pdf.kids[0]), 'Im1'), image)
  assert.ok(!pdf.object(pdf.kids[1]).includes('/Im1'))
  assert.deepEqual(pdf.stream(image), Buffer.from(pixels))
  for (const [i, id] of pdf.kids.entries()) {
    const page = pdf.object(id)
    assert.equal(pdf.link(pdf.object(pdf.link(page, 'Font')), 'F1'), font)
    assert.equal(pdf.stream(pdf.link(page, 'Contents')).toString(), pages[i].content)
  }
})

test('Chinese outlines preserve Unicode, sibling order, parent links and heading-specific destinations', () => {
  const marks: PdfBookmark[] = [
    { title: '引言', level: 3, page: 0, top: 72 },
    { title: '第 1 章 (传播子) 📝', level: 2, page: 0, top: 301.25 },
    { title: '1.1 \\phi <a>', level: 3, page: 0, top: 334.5 },
    { title: '1.2 矩阵元', level: 3, page: 1, top: 84 },
    { title: '第 2 章 散射', level: 2, page: 1, top: 415 },
    { title: '2.1 截面', level: 3, page: 1, top: 453 },
  ]
  const page = { content: '', images: {} }
  const name = '笔记 (1) \\∑ 🧮'
  const { object, link, title, catalog, outlines, kids, info } =
    readPdf(new PdfWriter().finish(name, [page, page], marks, {}))
  assert.equal(title(info), name)
  assert.match(catalog, /\/PageMode \/UseOutlines/)
  const visit = (parent: number): number[] => {
    const node = object(parent)
    let id = link(node, 'First')
    const result: number[] = []
    let previous = 0
    while (true) {
      const current = object(id)
      assert.equal(link(current, 'Parent'), parent)
      if (previous) assert.equal(link(current, 'Prev'), previous)
      else assert.ok(!current.includes('/Prev'))
      result.push(id)
      if (current.includes('/First')) result.push(...visit(id))
      assert.ok(result.length <= marks.length)
      if (!current.includes('/Next')) break
      previous = id
      id = link(current, 'Next')
    }
    assert.equal(link(node, 'Last'), id)
    assert.equal(Number(/\/Count (\d+)/.exec(node)?.[1]), result.length)
    return result
  }
  const ids = visit(outlines)
  assert.deepEqual(ids.map(id => title(object(id))), marks.map(mark => mark.title))
  assert.deepEqual(ids.map(id => link(object(id), 'Parent')), [outlines, outlines, ids[1], ids[1], outlines, ids[4]])
  for (const [i, mark] of marks.entries()) {
    const dest = /\/Dest \[(\d+) 0 R \/XYZ 0 ([\d.]+) null\]/.exec(object(ids[i]))
    assert.ok(dest)
    assert.equal(Number(dest[1]), kids[mark.page])
    assert.ok(Math.abs((PAGE_HEIGHT - mark.top) - Number(dest[2])) < .01)
  }
})

test('drafts without headings have a document bookmark even if the body is empty', context => {
  const previous = getLanguage()
  context.after(() => setLanguage(previous, false))
  setLanguage('zh', false)
  for (const name of ['', '空白笔记']) {
    const { object, link, title, outlines, kids } = readPdf(new PdfWriter().finish(name, [], [], {}))
    assert.equal(kids.length, 1)
    const first = object(link(object(outlines), 'First'))
    assert.equal(title(first), name || '未命名草稿')
    assert.ok(first.includes('/Dest [' + kids[0] + ' 0 R /XYZ 0 841.89 null]'))
    assert.match(object(outlines), /\/Count 1/)
  }
})

test('blank PDF titles follow the UI language and literal titles are preserved', context => {
  const previous = getLanguage()
  context.after(() => setLanguage(previous, false))
  for (const [language, fallback] of [['en', 'Untitled draft'], ['zh', '未命名草稿'], ['de', 'Unbenannter Entwurf']] as const) {
    setLanguage(language, false)
    for (const name of ['', '场论 / Felder']) {
      const { object, link, title, outlines } = readPdf(new PdfWriter().finish(name, [], [], {}))
      assert.equal(title(object(link(object(outlines), 'First'))), name || fallback)
    }
  }
})

test('a document with missing indirect objects or invalid page targets does not download', () => {
  const writer = new PdfWriter()
  writer.reserve()
  assert.throws(() => writer.finish('', [], [], {}), /PDF/)
  const mark: PdfBookmark = { title: '失效', page: 2, level: 2, top: 0 }
  assert.throws(() => new PdfWriter().finish('', [], [mark], {}), /PDF/)
})
