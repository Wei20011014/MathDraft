import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { countMath, parseLatexDocument, serializeDocument } from './latex.ts'
import { splitAlignmentRows } from './alignment.ts'
import { documentNumbering } from './numbering.ts'

test('the exported QFT notebook reopens without losing symbols, rows or equation numbers', () => {
  const source = readFileSync(new URL('../../examples/qft-derivations.tex', import.meta.url), 'utf8')
    .replace(/\r\n/g, '\n').trim()
  const doc = parseLatexDocument(source)
  assert.doesNotMatch(source, /\p{Script=Han}/u)
  assert.match(source, /The free scalar field/)
  const main = readFileSync(new URL('../../examples/main.tex', import.meta.url), 'utf8')
  assert.doesNotMatch(main, /\p{Script=Han}/u)
  assert.match(main, /Quantum Field Theory Notes/)
  const chapters: { sections: number, groups: number }[] = []
  for (const node of doc.content!) {
    if (node.type === 'heading' && node.attrs?.level === 2) {
      chapters.push({ sections: 0, groups: 0 })
    } else if (node.type === 'heading' && node.attrs?.level === 3) {
      assert.ok(chapters.length, 'a section must belong to a chapter')
      chapters.at(-1)!.sections++
    } else if (node.type === 'mathBlock') {
      assert.ok(chapters.at(-1)?.sections, 'every derivation must belong to a section')
      chapters.at(-1)!.groups++
    }
  }
  assert.deepEqual(chapters, [
    { sections: 3, groups: 10 },
    { sections: 2, groups: 5 },
    { sections: 3, groups: 9 },
    { sections: 2, groups: 6 },
  ])
  const groups = doc.content!.filter(node => node.type === 'mathBlock')
  assert.equal(countMath(doc), 105)
  assert.equal(groups.length, 30)
  let totalRows = 0
  for (const group of groups) {
    assert.equal(group.attrs?.kind, 'align')
    const rows = splitAlignmentRows(group.attrs!.latex)
    totalRows += rows.length
    for (const [index, row] of rows.entries()) {
      assert.equal((row.match(/\\nonumber\b/g) ?? []).length, Number(index < rows.length - 1))
    }
  }
  assert.equal(totalRows, 82)
  const labels = documentNumbering(doc).equations.map(eq => eq.label)
  assert.deepEqual(labels, [10, 5, 9, 6].flatMap((total, c) =>
    Array.from({ length: total }, (_, n) => '(' + (c + 1) + '.' + (n + 1) + ')')))
  const bySection = documentNumbering(doc, 'section')
  assert.equal(bySection.equations.filter(eq => eq.label.endsWith('.1)')).length, 10)
  assert.equal(bySection.equations.at(-1)?.label, '(4.2.3)')
  assert.equal(serializeDocument(doc), source)
})
