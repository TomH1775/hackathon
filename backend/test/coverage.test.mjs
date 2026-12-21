import {test} from 'node:test'
import assert from 'node:assert/strict'
import {planFiles, gradeShare} from '../src/select.mjs'
import {coverage, plan, MODEL_SCHEMA} from '../src/coverage.mjs'
import worker from '../src/index.mjs'
import {course, fx, geminiReply, sentFiles, validCoverage, validSnapshot} from './helpers.mjs'

const env = {GEMINI_API_KEY: 'test-key', GEMINI_MODEL: 'gemini-test'}
const mocked = JSON.parse(fx('gemini-coverage.json'))

test('fixture course is a valid CourseSnapshot', () => {
  assert.ok(validSnapshot(course()), JSON.stringify(validSnapshot.errors))
})

test('plan: test-linked file first, then modules since the previous test, newest first', () => {
  const p = planFiles(course(), '502')
  assert.deepEqual(p.files.map(f => f.id), ['905', '904', '902', '903'])
  assert.equal(p.prevTest.id, '501')
  assert.deepEqual(p.windowModules.map(m => m.id), ['12', '13'])
  assert.deepEqual(plan(course(), '502').files[0], {id: '905', name: 'Midterm study guide.pdf', download_url: 'https://example.instructure.com/courses/101/files/905/download'})
})

test('plan: first test takes modules from the start; no modules falls back to due dates', () => {
  assert.deepEqual(planFiles(course(), '501').files.map(f => f.id), ['901'])
  const c = course(); c.modules = []
  c.assignment_groups[1].assignments[0].file_ids = ['903']
  assert.deepEqual(planFiles(c, '502').files.map(f => f.id), ['905', '903'])
})

test('plan: unknown test is a 404', () => {
  assert.throws(() => planFiles(course(), '999'), {status: 404})
})

test('grade share from weighted groups', () => {
  const c = course(), g = c.assignment_groups[0]
  assert.equal(gradeShare(c, g, g.assignments[1]), 40) // 50% * 80/100
  c.apply_assignment_group_weights = false
  assert.equal(gradeShare(c, g, g.assignments[1]), 72.7) // 80/110
})

test('coverage on fixtures with mocked Gemini', async () => {
  let req
  const fetchImpl = async (url, init) => { req = JSON.parse(init.body); return geminiReply(mocked) }
  const out = await coverage(env, {course: course(), test_id: '502', files: sentFiles()}, {fetchImpl, now: new Date('2026-12-21T00:00:00Z')})

  assert.ok(validCoverage(out), JSON.stringify(validCoverage.errors))
  assert.deepEqual(req.generationConfig.responseJsonSchema, MODEL_SCHEMA)
  const parts = req.contents[0].parts
  assert.match(parts[0].text, /Test: Midterm Exam/)
  assert.match(parts[0].text, /Previous test: Quiz 1: Cells/)
  assert.match(parts[0].text, /Unit 2: Energy: Cellular respiration slides; Photosynthesis review/)
  assert.ok(parts.some(p => p.text?.includes('Glucose → 2 pyruvate')), 'pptx text sent')
  assert.ok(parts.some(p => p.text?.includes('Light reactions make ATP')), 'docx text sent')
  assert.ok(parts.some(p => p.inline_data?.mime_type === 'application/pdf'), 'pdf sent inline')

  assert.equal(out.based_on, 'files')
  assert.equal(out.model, 'gemini-test')
  assert.deepEqual(out.test, {id: '502', name: 'Midterm Exam', due_at: '2027-01-08T17:00:00Z', points_possible: 80, group_name: 'Exams', grade_share_pct: 40})
  assert.deepEqual(out.topics.map(t => t.name), ['Glycolysis', 'Electron transport chain', 'Light reactions', 'Enzymes and activation energy'])
  assert.deepEqual(out.topics[1].sources, [{file_id: '902', file_name: 'Cellular respiration slides', where: 'slide 10'}], 'made-up file id dropped')
  assert.equal(out.topics[3].importance, 'medium', 'bad enum coerced')
  assert.deepEqual(out.files.map(f => [f.id, f.status]), [['902', 'used'], ['903', 'used'], ['904', 'used'], ['905', 'missing']])
})

test('coverage with no readable files is titles_only and cites nothing', async () => {
  const out = await coverage(env, {course: course(), test_id: '502', files: []}, {fetchImpl: async () => geminiReply(mocked)})
  assert.equal(out.based_on, 'titles_only')
  assert.ok(out.topics.every(t => t.sources.length === 0))
  assert.ok(validCoverage(out))
})

test('Worker routes: /health, /coverage/plan, /coverage, errors, CORS', async () => {
  const realFetch = globalThis.fetch
  globalThis.fetch = async () => geminiReply(mocked)
  try {
    const call = (path, body, headers = {}) => worker.fetch(new Request('http://w' + path, body === undefined ? {headers} : {method: 'POST', headers: {'Content-Type': 'application/json', ...headers}, body: typeof body === 'string' ? body : JSON.stringify(body)}), env)
    assert.deepEqual(await (await call('/health')).json(), {ok: true, version: '0.1.0', model: 'gemini-test', gemini_key: true})

    const planRes = await call('/coverage/plan', {course: course(), test_id: '502'})
    assert.equal((await planRes.json()).files.length, 4)

    const res = await call('/coverage', {course: course(), test_id: '502', files: sentFiles()}, {Origin: 'chrome-extension://abc'})
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'chrome-extension://abc')
    assert.ok(validCoverage(await res.json()))

    assert.equal((await call('/coverage', '{nope')).status, 400)
    assert.equal((await call('/coverage', {course: {id: '1'}, test_id: '502'})).status, 400)
    assert.equal((await call('/coverage', {course: course(), test_id: '999'})).status, 404)
    assert.equal((await call('/health', undefined, {Origin: 'https://evil.example'})).status, 403)
    assert.equal((await worker.fetch(new Request('http://w/coverage', {method: 'POST', body: '{}'}), {})).status, 400)
    const nokey = await worker.fetch(new Request('http://w/coverage', {method: 'POST', body: JSON.stringify({course: course(), test_id: '502'})}), {})
    assert.equal(nokey.status, 503)
  } finally {
    globalThis.fetch = realFetch
  }
})
