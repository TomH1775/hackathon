import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {filesToParts, pptxText, docxText, detectKind} from '../src/files.mjs'

const fx = n => readFileSync(new URL('fixtures/' + n, import.meta.url))
const b64 = n => fx(n).toString('base64')

test('pptx: slides in numeric order, entities decoded, notes attached', () => {
  const t = pptxText(new Uint8Array(fx('cell-respiration.pptx')))
  assert.match(t, /--- slide 1 ---\nCellular Respiration\nGlycolysis & the Krebs cycle/)
  assert.ok(t.indexOf('slide 2 ---') < t.indexOf('slide 10 ---'), '2 before 10')
  assert.match(t, /Glucose → 2 pyruvate/)
  assert.match(t, /Notes: Stress that glycolysis happens in the cytoplasm\.$/m)
})

test('docx: runs joined per paragraph', () => {
  assert.equal(docxText(new Uint8Array(fx('photosynthesis.docx'))), 'Photosynthesis review\nLight reactions make ATP and NADPH.')
})

test('detectKind uses mime, then extension, then PDF magic', () => {
  assert.equal(detectKind({mime_type: 'application/pdf; charset=binary', name: 'x'}), 'pdf')
  assert.equal(detectKind({name: 'Lecture 4.PPTX'}), 'pptx')
  assert.equal(detectKind({name: 'download', data: b64('enzymes.pdf')}), 'pdf')
  assert.equal(detectKind({name: 'photo.jpg', mime_type: 'image/jpeg'}), 'other')
})

test('filesToParts: PDF inline, Office as text, junk reported', () => {
  const {parts, report} = filesToParts([
    {id: '1', name: 'enzymes.pdf', data: b64('enzymes.pdf')},
    {id: 2, name: 'cell-respiration.pptx', data: b64('cell-respiration.pptx')},
    {id: '3', name: 'photosynthesis.docx', data: b64('photosynthesis.docx')},
    {id: '4', name: 'broken.pptx', data: Buffer.from('nope').toString('base64')},
    {id: '5', name: 'pic.png', mime_type: 'image/png', data: 'AAAA'},
  ])
  assert.equal(parts[1].inline_data.mime_type, 'application/pdf')
  assert.equal(parts[1].inline_data.data, b64('enzymes.pdf'))
  assert.match(parts[0].text, /FILE id=1 \(PDF\)/)
  assert.match(parts[2].text, /FILE id=2 \(PPTX\)[\s\S]*Electron transport chain/)
  assert.deepEqual(report.map(r => [r.id, r.status]), [['1', 'used'], ['2', 'used'], ['3', 'used'], ['4', 'skipped'], ['5', 'skipped']])
  assert.equal(report[3].reason, 'could not read file')
  assert.equal(report[4].reason, 'unsupported type')
})
