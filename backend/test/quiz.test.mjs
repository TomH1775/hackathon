import {test} from 'node:test'
import assert from 'node:assert/strict'
import {isAnswerKey, planTopicFiles} from '../src/select.mjs'
import {diagnostic, practice} from '../src/quiz.mjs'
import {checkAnswer, pickSpread} from '../src/questions.mjs'
import {docxText, pptxText} from '../src/files.mjs'
import {answerFor, algebraTopics as topics} from '../scripts/fake-quiz.mjs'
import worker from '../src/index.mjs'
import {algebra, algebraFiles, fx, geminiReply, validDiagnostic, validPractice, validSnapshot} from './helpers.mjs'

const env = {GEMINI_API_KEY: 'test-key', GEMINI_MODEL: 'gemini-test'}
const body = () => ({course: algebra(), test_id: '701', topics, files: algebraFiles()})
const fake = calls => async (url, init) => { const b = JSON.parse(init.body); calls?.push(b); return geminiReply(answerFor(b)) }

test('answer keys are told apart from lesson titles', () => {
  for (const n of ['4.3 KEY.pdf', 'Unit 4 Review ANSWERS', 'ws_4-2_key', '4.1 Worksheet Solutions.pdf', 'Study guide (answer key)', 'HW 3 ans key']) assert.ok(isAnswerKey(n), n)
  for (const n of ['Key terms', 'Unit 2 key concepts', 'Solutions of quadratic equations', 'Solutions and concentration worksheet', 'Monkeys', '4.1 Worksheet', 'Keyboarding']) assert.ok(!isAnswerKey(n), n)
})

test('plan for topics: cited files, then answer keys', () => {
  assert.ok(validSnapshot(algebra()), JSON.stringify(validSnapshot.errors))
  assert.deepEqual(planTopicFiles(algebra(), '701', topics).files.map(f => f.id), ['911', '912', '913'])
  assert.deepEqual(planTopicFiles(algebra(), '701', [topics[1]]).files.map(f => f.id), ['911', '913'])
  assert.deepEqual(planTopicFiles(algebra(), '701', topics, 2).files.map(f => f.id), ['911', '913'], 'a key keeps its slot')
  assert.deepEqual(planTopicFiles(algebra(), '701', [{name: 'x'}]).files.map(f => f.id), ['911', '912', '913'], 'no citations: the usual plan')
})

test('equations and superscripts survive as text', () => {
  assert.match(pptxText(fx('quadratics.pptx')), /x\^\(2\) - 5x \+ 6 = 0/)
  assert.match(docxText(fx('worksheet-key.docx')), /two complex solutions/)
})

test('diagnostic: 5 to 8 questions, bad ones dropped, solver never sees the answers', async () => {
  const calls = []
  const out = await diagnostic(env, body(), {fetchImpl: fake(calls)})
  assert.ok(validDiagnostic(out), JSON.stringify(validDiagnostic.errors))
  assert.equal(out.questions.length, 7)
  assert.deepEqual(new Set(out.questions.map(q => q.topic)), new Set(topics.map(t => t.name)))
  assert.deepEqual([...out.dropped].sort(), ['math check failed', 'quote not in file', 'solver disagreed'])
  assert.equal(out.short, false)
  assert.ok(out.questions.every(q => q.check.method !== 'course_file'))
  assert.ok(out.questions.filter(q => q.type === 'choice').every(q => q.choices[q.answer_index] === q.answer), 'index follows the shuffle')
  assert.equal(out.questions[0].source.url, 'https://example.instructure.com/courses/202/files/911')

  assert.equal(calls.length, 2)
  const quiz = calls[1].contents[0].parts[0].text
  assert.match(quiz, /ANSWER KEY files: id=913/)
  assert.doesNotMatch(quiz, /answer_index|"answer"/)
})

test('practice: 3 to 5 worked problems for each missed topic', async () => {
  const out = await practice(env, body(), {fetchImpl: fake()})
  assert.ok(validPractice(out), JSON.stringify(validPractice.errors))
  assert.deepEqual(out.topics.map(t => [t.topic, t.problems.length, t.short]), [['Solving by factoring', 5, false], ['The discriminant', 5, false]])
  for (const p of out.topics.flatMap(t => t.problems)) assert.ok(p.solution.length)
  assert.equal(out.topics[1].problems.find(p => p.check.method === 'answer_key').check.quote_confirmed, true)
})

test('practice skips questions already seen, retries once, then says it is short', async () => {
  const calls = []
  const out = await practice(env, {...body(), topics: [topics[1]], avoid: ['x^2 + 6x + 9', 'x^2 + 2x + 5', 'x^2 + 6x + k'].map((e, i) => `${i < 2 ? 'What is the discriminant of' : 'For which k does'} ${e} = 0${i < 2 ? '?' : ' have one real solution?'}`).concat('What does a negative discriminant tell you?')}, {fetchImpl: fake(calls)})
  assert.equal(out.topics[0].problems.length, 2)
  assert.equal(out.topics[0].short, true)
  assert.equal(calls.filter(c => c.generationConfig.responseJsonSchema.properties.questions).length, 2)
})

test('a check needs a real basis', () => {
  const used = [{id: '1', name: 'Notes.pdf'}, {id: '2', name: 'Notes KEY.pdf'}, {id: '3', name: 'Slides'}], texts = new Map([['3', 'mitochondriamakeatp']])
  const q = {type: 'choice', choices: ['ATP', 'DNA', 'RNA', 'CO2'], answer_index: 0, answer: 'ATP'}
  const s = (evidence, more) => ({steps: ['ATP'], answer_index: 0, answer: 'ATP', one_right_answer: true, math: {kind: 'none', expression: ''}, evidence, ...more})
  const run = x => { const r = checkAnswer(q, x, {used, texts}); return r.reason ?? [r.check.method, r.check.quote_confirmed] }
  assert.deepEqual(run(s({file_id: '2', where: '#1', quote: 'ATP'})), ['answer_key', false])
  assert.deepEqual(run(s({file_id: '3', where: '', quote: 'Mitochondria make ATP.'})), ['course_file', true])
  assert.equal(run(s({file_id: '3', where: '', quote: 'Ribosomes make ATP'})), 'quote not in file')
  assert.equal(run(s({file_id: '9', where: '', quote: 'ATP'})), 'nothing to check against')
  assert.equal(run(s({file_id: '2', where: '', quote: ''})), 'nothing to check against')
  assert.equal(run(s({file_id: '2', where: '', quote: 'ATP'}, {one_right_answer: false})), 'unclear question')
  assert.equal(run(undefined), 'not solved')
})

test('slide-checked questions only fill gaps', () => {
  const q = (topic, method, prompt) => ({topic, prompt, check: {method}})
  const qs = [q('A', 'course_file', 'a1'), q('A', 'math', 'a2'), q('A', 'course_file', 'a3'), q('B', 'course_file', 'b1')]
  assert.deepEqual(pickSpread(qs, [{name: 'A'}, {name: 'B'}], {min: 2, max: 8}).map(x => x.prompt), ['a2', 'b1'])
  assert.deepEqual(pickSpread(qs, [{name: 'A'}, {name: 'B'}], {min: 4, max: 8}).length, 4)
})

test('routes: /diagnostic, /practice, plan with topics, bad input', async () => {
  const realFetch = globalThis.fetch
  globalThis.fetch = fake()
  try {
    const call = (path, b) => worker.fetch(new Request('http://w' + path, {method: 'POST', body: JSON.stringify(b)}), env)
    assert.ok(validDiagnostic(await (await call('/diagnostic', body())).json()))
    assert.ok(validPractice(await (await call('/practice', body())).json()))
    assert.equal((await (await call('/coverage/plan', {...body(), topics: [topics[1]]})).json()).files.length, 2)
    assert.equal((await call('/diagnostic', {...body(), topics: []})).status, 400)
    assert.equal((await call('/practice', {...body(), topics: [{}]})).status, 400)
    assert.equal((await call('/diagnostic', {...body(), files: []})).status, 422)
  } finally { globalThis.fetch = realFetch }
})
