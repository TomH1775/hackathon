import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { demoServer } from '../popup/demo.mjs'
import { recall } from '../lib/recall.mjs'
import { scoreDiagnostic, isRight } from '../lib/quiz.mjs'
test('popup entry and bundled assets exist', () => {
  const path = (p) => new URL('../' + p, import.meta.url)
  const m = JSON.parse(readFileSync(path('manifest.json')))
  assert.equal(m.action.default_popup, 'popup/index.html')
  assert.ok(!m.permissions.includes('sidePanel'))
  for (const f of [
    m.action.default_popup,
    m.background.service_worker,
    ...Object.values(m.icons),
    'lib/pdf.worker.min.mjs',
  ])
    assert.ok(existsSync(path(f)))
})
test('offline lesson targets just the missed skill', async () => {
  const { questions } = await demoServer.diagnostic()
  const s = scoreDiagnostic(questions, { a: 0, b: '9', c: 2 })
  assert.deepEqual(s.missed, ['Linear equations'])
  for (const name of questions.map((q) => q.topic)) {
    const { problems } = await demoServer.practice(null, null, { name })
    assert.equal(problems.length, 2)
    for (const q of problems) assert.ok(q.topic === name && isRight(q, q.answer_index ?? q.answer))
  }
})
test('recall drops logistical instructions, deduplicates and limits the deck', () => {
  assert.deepEqual(
    recall('Submit by Friday. Mitosis is nuclear division. Mitosis is nuclear division.'),
    [['Which term fits this description? nuclear division.', 'Mitosis']],
  )
  assert.equal(
    recall(Array.from({ length: 20 }, (_, i) => 'Term ' + i + ' is test number ' + i).join('\n')).length,
    12,
  )
})
