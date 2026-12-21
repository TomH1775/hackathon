export const IS_TEST = /test|quiz|exam|midterm|final\b/i
export const MAX_FILE_BYTES = 20 * 1024 * 1024
export const coverageKey = (courseId, testId) => `coverage:${courseId}:${testId}`

// Tests and quizzes not yet due, soonest first.
export function upcomingTests(course, now = new Date()) {
  return course.assignment_groups.flatMap(g => g.assignments)
    .filter(a => IS_TEST.test(a.name) && a.due_at && Date.parse(a.due_at) > now.getTime() && !a.omit_from_final_grade)
    .sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at))
}

// Asks the Worker which files matter, downloads them with the student's session
// (fetchFile), and posts them for a Coverage. A file that fails to download is
// left out; the Worker reports it as missing.
export async function requestCoverage({api, course, testId, fetchFile, fetchImpl = fetch}) {
  const post = async (path, body) => {
    const r = await fetchImpl(api + path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)})
    const data = await r.json().catch(() => ({}))
    if (!r.ok) throw Error(data.error ? `Coverage ${r.status}: ${data.error}` : `Coverage ${r.status}`)
    return data
  }
  const plan = await post('/coverage/plan', {course, test_id: testId})
  const files = []
  for (const f of plan.files) {
    try { files.push({id: f.id, name: f.name, ...await fetchFile(f.download_url)}) } catch {}
  }
  return post('/coverage', {course, test_id: testId, files})
}

// Downloads a Canvas file with the browser's Canvas cookies. Returns {mime_type, data: base64}.
export async function fetchCanvasFile(url, fetchImpl = fetch) {
  const r = await fetchImpl(url, {credentials: 'include'})
  if (!r.ok) throw Error('HTTP ' + r.status)
  const blob = await r.blob()
  if (blob.size > MAX_FILE_BYTES) throw Error('too large')
  const bytes = new Uint8Array(await blob.arrayBuffer())
  return {mime_type: blob.type || r.headers.get('content-type') || '', data: toBase64(bytes)}
}

export function toBase64(bytes) {
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64()
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
