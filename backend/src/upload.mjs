import {HttpError} from './http.mjs'
import {DEFAULT_BASE} from './gemini.mjs'
import {MAX_PDF_BYTES} from './files.mjs'

// Streams one PDF to Gemini's Files API and returns its uri, so later calls can point at it.
// The bytes never enter Worker memory: parsing them as base64 JSON would blow the free
// plan's 10 ms of CPU at about 1 MB. Google deletes uploads after 48 hours.
export async function uploadPdf(env, request, fetchImpl = fetch, wait = ms => new Promise(r => setTimeout(r, ms))) {
  if (!env.GEMINI_API_KEY) throw new HttpError(503, 'GEMINI_API_KEY is not set on the Worker')
  if ((request.headers.get('Content-Type') || '').split(';')[0] !== 'application/pdf') throw new HttpError(415, 'only application/pdf')
  const size = Number(request.headers.get('Content-Length'))
  if (!size || !request.body) throw new HttpError(411, 'Content-Length required')
  if (size > MAX_PDF_BYTES) throw new HttpError(413, 'pdf too large')
  const base = env.GEMINI_API_BASE || DEFAULT_BASE, key = {'x-goog-api-key': env.GEMINI_API_KEY}

  const start = await fetchImpl(`${base}/upload/v1beta/files`, {
    method: 'POST',
    headers: {...key, 'Content-Type': 'application/json', 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(size), 'X-Goog-Upload-Header-Content-Type': 'application/pdf'},
    body: JSON.stringify({file: {display_name: 'course file'}}),
  })
  const url = start.headers.get('x-goog-upload-url')
  if (!start.ok || !url) throw await failed('start', start)
  const sent = await fetchImpl(url, {
    method: 'POST', body: request.body, duplex: 'half',
    headers: {'Content-Length': String(size), 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize'},
  })
  if (!sent.ok) throw await failed('send', sent)
  let {file} = await sent.json()
  for (let i = 0; file?.state === 'PROCESSING' && i < 5; i++) {
    await wait(500 * (i + 1))
    const r = await fetchImpl(`${base}/v1beta/${file.name}`, {headers: key})
    if (r.ok) file = await r.json()
  }
  if (!file?.uri || (file.state && file.state !== 'ACTIVE')) throw new HttpError(502, 'Gemini could not read the file')
  return {uri: file.uri}
}

async function failed(step, res) {
  console.error('gemini upload', step, res.status, (await res.text()).slice(0, 300))
  return new HttpError(res.status === 429 ? 429 : 502, `Gemini upload ${res.status}`)
}
