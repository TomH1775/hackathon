import {detectKind, pptxText, docxText} from '../lib/office.mjs'

export const MAX_FILE_BYTES = 20 * 1024 * 1024
const UPLOAD_LIFE = 24 * 3600e3 // Gemini drops uploads after 48 h

// Talks to the Worker. Files are prepared here, because the Worker has very little CPU
// time: Office files are turned into text, PDFs are uploaded once and then named by uri.
// Prepared files are remembered for as long as this client lives.
export function radarApi({api, fetchFile = fetchCanvasFile, fetchImpl = fetch}) {
  const cache = new Map()

  async function post(path, body, type = 'application/json') {
    const r = await fetchImpl(api + path, {method: 'POST', headers: {'Content-Type': type}, body: type === 'application/json' ? JSON.stringify(body) : body})
    const data = await r.json().catch(() => ({}))
    if (!r.ok) throw Error(data.error ? `Radar server ${r.status}: ${data.error}` : `Radar server ${r.status}`)
    return data
  }

  async function prepare(f) {
    const {mime_type, bytes} = await fetchFile(f.download_url)
    const kind = detectKind({mime_type, name: f.name, data: toBase64(bytes.subarray(0, 6))})
    if (kind === 'pptx') return {kind, text: pptxText(bytes)}
    if (kind === 'docx') return {kind, text: docxText(bytes)}
    if (kind === 'text') return {kind, text: new TextDecoder().decode(bytes)}
    if (kind !== 'pdf') return {mime_type, data: ''} // the Worker reports it as unsupported
    return post('/files', new Blob([bytes], {type: 'application/pdf'}), 'application/pdf')
  }

  function get(f) {
    const hit = cache.get(f.id)
    if (hit && Date.now() - hit.at < UPLOAD_LIFE) return hit.file
    const file = prepare(f)
    cache.set(f.id, {at: Date.now(), file})
    file.catch(() => cache.delete(f.id))
    return file
  }

  // Asks which files matter, prepares them and posts them with `extra`. A file that fails
  // is left out; the Worker reports it as missing.
  async function send(path, course, testId, extra = {}) {
    const base = {course: withoutGrades(course), test_id: testId, ...extra}
    const plan = await post('/coverage/plan', base)
    const files = []
    for (const f of plan.files) {
      try { files.push({id: f.id, name: f.name, ...await get(f)}) } catch (e) { console.warn('file skipped', f.id, e) }
    }
    return post(path, {...base, files})
  }

  return {
    coverage: (course, testId) => send('/coverage', course, testId),
    diagnostic: (course, testId, topics, avoid = []) => send('/diagnostic', course, testId, {topics, avoid}),
    // One topic per call keeps each request short, and finished topics show up as they land.
    practice: async (course, testId, topic, avoid = []) => {
      const r = await send('/practice', course, testId, {topics: [topic], avoid})
      return {...r.topics[0], model: r.model, generated_at: r.generated_at}
    },
  }
}

// The Worker only needs the course outline. Scores stay on this computer.
export function withoutGrades(course) {
  return {...course, current_score: null, assignment_groups: course.assignment_groups.map(g => ({...g, assignments: g.assignments.map(a => ({...a, submission: null}))}))}
}

// Downloads a Canvas file with the browser's Canvas cookies.
export async function fetchCanvasFile(url, fetchImpl = fetch) {
  const r = await fetchImpl(url, {credentials: 'include'})
  if (!r.ok) throw Error('HTTP ' + r.status)
  const blob = await r.blob()
  if (blob.size > MAX_FILE_BYTES) throw Error('too large')
  return {mime_type: blob.type || r.headers.get('content-type') || '', bytes: new Uint8Array(await blob.arrayBuffer())}
}

function toBase64(bytes) { return btoa(String.fromCharCode(...bytes)) }
