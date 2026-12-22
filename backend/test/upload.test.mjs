import {test} from 'node:test'
import assert from 'node:assert/strict'
import {uploadPdf} from '../src/upload.mjs'
import {filesToParts} from '../src/files.mjs'

const env = {GEMINI_API_KEY: 'k'}, uri = 'https://generativelanguage.googleapis.com/v1beta/files/abc-1'
const req = (headers = {}) => new Request('http://w/files', {method: 'POST', body: '%PDF-', headers: {'Content-Type': 'application/pdf', 'Content-Length': '5', ...headers}})

test('streams a PDF to Gemini and waits until it is ready', async () => {
  const seen = []
  const fetchImpl = async (url, init) => {
    seen.push([url, init])
    if (seen.length === 1) return new Response('{}', {headers: {'x-goog-upload-url': 'https://up/1'}})
    if (seen.length === 2) { assert.equal(await new Response(init.body).text(), '%PDF-'); return Response.json({file: {name: 'files/abc-1', uri, state: 'PROCESSING'}}) }
    return Response.json({name: 'files/abc-1', uri, state: 'ACTIVE'})
  }
  assert.deepEqual(await uploadPdf(env, req(), fetchImpl, async () => {}), {uri})
  assert.equal(seen[0][0], 'https://generativelanguage.googleapis.com/upload/v1beta/files')
  assert.equal(seen[0][1].headers['X-Goog-Upload-Header-Content-Length'], '5')
  assert.equal(seen[1][1].headers['X-Goog-Upload-Command'], 'upload, finalize')
  assert.equal(seen[2][0], 'https://generativelanguage.googleapis.com/v1beta/files/abc-1')
})

test('refuses other types, unknown or large sizes, and upstream failures', async () => {
  const no = () => assert.fail()
  await assert.rejects(uploadPdf(env, req({'Content-Type': 'text/html'}), no), {status: 415})
  await assert.rejects(uploadPdf(env, req({'Content-Length': '99999999'}), no), {status: 413})
  await assert.rejects(uploadPdf({}, req(), no), {status: 503})
  await assert.rejects(uploadPdf(env, req(), async () => new Response('no', {status: 403})), {status: 502})
})

test('uploaded files are referenced by uri, and only Gemini uris', () => {
  const {parts, report} = filesToParts([{id: '1', name: 'a.pdf', uri}, {id: '2', name: 'b.pdf', uri: 'https://evil.example/files/x'}])
  assert.deepEqual(parts[1], {file_data: {mime_type: 'application/pdf', file_uri: uri}})
  assert.deepEqual(report.map(r => r.status), ['used', 'skipped'])
})
