import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {upcomingTests, lastTest, requestCoverage} from '../fetcher/coverage.mjs'
import {radarApi, fetchCanvasFile} from '../fetcher/api.mjs'

const course = {id: '7', current_score: 91, assignment_groups: [{name: 'All', assignments: [
  {id: '1', name: 'Unit 2 Test', due_at: '2030-02-01T00:00:00Z', submission: {score: 5}},
  {id: '2', name: 'HW 4', due_at: '2030-01-05T00:00:00Z'},
  {id: '3', name: 'Quiz 3', due_at: '2030-01-10T00:00:00Z'},
  {id: '4', name: 'Quiz 1', due_at: '2020-01-10T00:00:00Z'},
  {id: '5', name: 'Final exam', due_at: null},
  {id: '6', name: 'Unit 2 Test Review', due_at: '2030-01-30T00:00:00Z'},
]}, {name: 'Assessments', assignments: [{id: '8', name: 'Unit 3', due_at: '2030-03-01T00:00:00Z'}]}], modules: [], files: []}

test('upcoming tests: by name or category, not reviews, soonest first', () => {
  assert.deepEqual(upcomingTests(course, new Date('2029-12-01')).map(a => a.id), ['3', '1', '8'])
  assert.equal(lastTest(course, new Date('2029-12-01')).id, '4')
  assert.equal(lastTest(course, new Date('2019-12-01')), undefined)
})

const pptx = readFileSync(new URL('../../backend/test/fixtures/quadratics.pptx', import.meta.url))
const pdf = new TextEncoder().encode('%PDF-1.4 hello')

function fakeWorker() {
  const calls = []
  return {calls, fetchImpl: async (url, init) => {
    const path = url.replace('http://api', ''), body = path === '/files' ? init.body : JSON.parse(init.body)
    calls.push({path, body, type: init.headers['Content-Type']})
    const out = path === '/coverage/plan' ? {files: [{id: '10', name: 'notes', download_url: 'https://s/10'}, {id: '11', name: 'b', download_url: 'https://s/11'}, {id: '12', name: 'slides.pptx', download_url: 'https://s/12'}]}
      : path === '/files' ? {uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc'}
      : path === '/practice' ? {model: 'm', generated_at: 'now', topics: [{topic: 'T', problems: [1], short: true}]} : {topics: []}
    return new Response(JSON.stringify(out))
  }}
}
const fetchFile = async url => {
  if (url.endsWith('11')) throw Error('403')
  return url.endsWith('12') ? {mime_type: '', bytes: new Uint8Array(pptx)} : {mime_type: 'application/octet-stream', bytes: pdf}
}

test('coverage: plan, prepare files, post; PDFs by uri, Office as text, failures left out', async () => {
  const w = fakeWorker()
  assert.deepEqual(await requestCoverage({api: 'http://api', course, testId: '3', fetchFile, fetchImpl: w.fetchImpl}), {topics: []})
  assert.deepEqual(w.calls.map(c => c.path), ['/coverage/plan', '/files', '/coverage'])
  assert.equal(w.calls[1].type, 'application/pdf')
  assert.equal(await w.calls[1].body.text(), '%PDF-1.4 hello')
  const {files, test_id} = w.calls[2].body
  assert.equal(test_id, '3')
  assert.deepEqual(files[0], {id: '10', name: 'notes', uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc'})
  assert.equal(files[1].kind, 'pptx')
  assert.match(files[1].text, /x\^\(2\) - 5x/)
  assert.equal(files.length, 2)
})

test('grades never leave the computer', async () => {
  const w = fakeWorker()
  await requestCoverage({api: 'http://api', course, testId: '3', fetchFile, fetchImpl: w.fetchImpl})
  for (const c of w.calls.filter(c => c.body.course)) {
    assert.equal(c.body.course.current_score, null)
    assert.ok(c.body.course.assignment_groups.every(g => g.assignments.every(a => a.submission === null)))
  }
  assert.equal(course.assignment_groups[0].assignments[0].submission.score, 5, 'the saved snapshot is untouched')
})

test('diagnostic and practice reuse prepared files', async () => {
  const w = fakeWorker(), api = radarApi({api: 'http://api', fetchFile, fetchImpl: w.fetchImpl})
  await api.diagnostic(course, '3', [{name: 'T'}])
  const p = await api.practice(course, '3', {name: 'T'}, ['seen'])
  assert.deepEqual(p, {topic: 'T', problems: [1], short: true, model: 'm', generated_at: 'now'})
  assert.equal(w.calls.filter(c => c.path === '/files').length, 1)
  assert.deepEqual(w.calls.at(-1).body.avoid, ['seen'])
  assert.deepEqual(w.calls.at(-1).body.topics, [{name: 'T'}])
})

test('Worker errors are surfaced', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({error: 'test 9 not in course 7'}), {status: 404})
  await assert.rejects(requestCoverage({api: 'x', course, testId: '9', fetchImpl}), /Radar server 404: test 9 not in course 7/)
})

test('fetchCanvasFile sends cookies', async () => {
  let init
  const out = await fetchCanvasFile('https://s/1', async (u, i) => { init = i; return new Response(new Blob([new Uint8Array([65, 66])], {type: 'application/pdf'})) })
  assert.equal(init.credentials, 'include')
  assert.deepEqual(out, {mime_type: 'application/pdf', bytes: new Uint8Array([65, 66])})
})
