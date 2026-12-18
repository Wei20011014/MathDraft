import assert from 'node:assert/strict'
import test from 'node:test'
import { paginate, textTokens, wrapWords } from './pdfLayout.ts'
import { headingPrefix } from './numbering.ts'
import { getLanguage, setLanguage } from './i18n.ts'

test('chapter and section destinations follow their paragraph onto the next page', () => {
  const pos = paginate([
    { height: 50, gap: 5 },
    { height: 20, gap: 9, keepNext: true },
    { height: 15, gap: 6, keepNext: true },
    { height: 25, gap: 5 },
  ], 10, 110)
  assert.deepEqual(pos, [
    { page: 0, top: 10 },
    { page: 1, top: 10 },
    { page: 1, top: 36 },
    { page: 1, top: 56 },
  ])
})

test('an oversized derivation fills consecutive pages without breaking a formula row', () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ height: 25, gap: 0, keepNext: i < 9 }))
  const pos = paginate(rows, 20, 120)
  assert.deepEqual(pos.map(p => p.page), [0, 0, 0, 0, 1, 1, 1, 1, 2, 2])
  assert.ok(pos.every(p => p.top >= 20 && p.top + 25 <= 120))
})

test('a drawing stays with its caption and an oversized row cannot be clipped silently', context => {
  const previous = getLanguage()
  context.after(() => setLanguage(previous, false))
  setLanguage('zh', false)
  assert.deepEqual(paginate([
    { height: 30, gap: 0 },
    { height: 50, gap: 10, keepNext: true },
    { height: 15, gap: 5 },
  ], 5, 105), [{ page: 0, top: 5 }, { page: 1, top: 5 }, { page: 1, top: 60 }])
  assert.throws(() => paginate([{ height: 101, gap: 0 }], 5, 105), /高度/)
  assert.deepEqual(paginate([], 5, 105), [])
})

test('inline formula images remain whole next to punctuation and hard breaks', () => {
  const atom = { width: 3 }
  const lines = wrapWords<{width: number; text?: string}>([
    { text: '取', width: 1 }, atom, { text: '。', width: 1 }, { text: '\n', width: 0 },
    { text: 'Wick', width: 4 }, { text: ' ', width: 1 }, { text: '积', width: 1 },
  ], 4)
  assert.deepEqual(lines.map(row => row.map(w => w.text ?? 'x').join('')), ['取', 'x。', 'Wick', '积'])
  assert.equal(lines[1][0], atom)
})

test('wrapping preserves Latin words, normalized breaks and Chinese opening punctuation', () => {
  assert.deepEqual(textTokens('Wick 取 1.25\r\nU(1)'), ['Wick',' ','取',' ','1.25','\n','U','(','1',')'])
  const words = textTokens('推导（续）').map(text => ({ text, width: 1 }))
  assert.deepEqual(wrapWords(words, 3).map(row => row.map(w => w.text).join('')), ['推导', '（续）'])
})

test('preview and PDF share heading prefixes without duplicating manually numbered headings', context => {
  const previous = getLanguage()
  context.after(() => setLanguage(previous, false))
  setLanguage('zh', false)
  const heading = { pos: 0, level: 2 as const, number: '1', title: '自由场' }
  assert.equal(headingPrefix(heading), '第 1 章')
  assert.equal(headingPrefix({ ...heading, title: '第一章 自由场' }), '')
  assert.equal(headingPrefix({ ...heading, title: '01 自由场' }), '')
  assert.equal(headingPrefix({ ...heading, level: 3, number: '1.2' }), '1.2')
})
