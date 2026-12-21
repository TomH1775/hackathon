import test from 'node:test'
import assert from 'node:assert/strict'
import {upcomingTests, requestCoverage, fetchCanvasFile, toBase64} from '../fetcher/coverage.mjs'

const course = {id: '7', assignment_groups: [{assignments: [
  {id: '1', name: 'Unit 2 Test', due_at: '2030-02-01T00:00:00Z'},
  {id: '2', name: 'HW 4', due_at: '2030-01-05T00:00:00Z'},
  {id: '3', name: 'Quiz 3', due_at: '2030-01-10T00:00:00Z'},
  {id: '4', name: 'Quiz 1', due_at: '2020-01-10T00:00:00Z'},
  {id: '5', name: 'Final exam', due_at: null},
]}], modules: [], files: []}

test('upcoming tests: future, test-like names, soonest first', () => {
  assert.deepEqual(upcomingTests(course, new Date('2029-12-01')).map(a => a.id), ['3', '1'])
})

test('requestCoverage: plan, download, post; failed downloads left out', async () => {
  const calls = []
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body); calls.push([url, body])
    return new Response(JSON.stringify(url.endsWith('/plan')
      ? {files: [{id: '10', name: 'a.pdf', download_url: 'https://s/10'}, {id: '11', name: 'b.pptx', download_url: 'https://s/11'}]}
      : {topics: []}))
  }
  const fetchFile = async url => { if (url.endsWith('11')) throw Error('403'); return {mime_type: 'application/pdf', data: 'QUJD'} }
  const out = await requestCoverage({api: 'http://api', course, testId: '3', fetchFile, fetchImpl})
  assert.deepEqual(out, {topics: []})
  assert.equal(calls[0][0], 'http://api/coverage/plan')
  assert.deepEqual(calls[1][1].files, [{id: '10', name: 'a.pdf', mime_type: 'application/pdf', data: 'QUJD'}])
  assert.equal(calls[1][1].test_id, '3')
})

test('requestCoverage surfaces Worker errors', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({error: 'test 9 not in course 7'}), {status: 404})
  await assert.rejects(requestCoverage({api: 'x', course, testId: '9', fetchFile: null, fetchImpl}), /Coverage 404: test 9 not in course 7/)
})

test('fetchCanvasFile sends cookies and base64-encodes', async () => {
  let init
  const out = await fetchCanvasFile('https://s/1', async (u, i) => { init = i; return new Response(new Blob([new Uint8Array([65, 66, 67])], {type: 'application/pdf'})) })
  assert.equal(init.credentials, 'include')
  assert.deepEqual(out, {mime_type: 'application/pdf', data: 'QUJD'})
  assert.equal(toBase64(new Uint8Array(70000).fill(255)), Buffer.alloc(70000, 255).toString('base64'))
})
