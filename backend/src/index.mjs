import {json, HttpError} from './http.mjs'
import {plan, coverage, readCoverageBody} from './coverage.mjs'
import {uploadPdf} from './upload.mjs'
import {diagnostic, practice, readQuizBody, readTopics} from './quiz.mjs'

const MAX_BODY = 45 * 1024 * 1024

const VERSION = '0.2.0'

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const origin = request.headers.get('Origin')
    const cors = corsHeaders(origin, env)
    if (origin && !cors) return json({error: 'origin not allowed'}, 403)
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors})

    let res
    try {
      res = await route(request, env, url)
    } catch (e) {
      const status = e.status || 500
      res = json({error: status === 500 ? 'internal error' : e.message}, status)
      if (status === 500) console.error(e)
    }
    for (const [k, v] of Object.entries(cors ?? {})) res.headers.set(k, v)
    return res
  },
}

async function route(request, env, url) {
  const key = request.method + ' ' + url.pathname
  if (key === 'GET /health') return json({ok: true, version: VERSION, model: env.GEMINI_MODEL ?? null, gemini_key: !!env.GEMINI_API_KEY})
  if (key === 'POST /files') return json(await uploadPdf(env, request))
  if (key === 'POST /coverage/plan') {
    const body = await readJson(request)
    const {course, test_id} = readCoverageBody(body, {needFiles: false})
    return json(plan(course, test_id, body.topics == null ? null : readTopics(body.topics)))
  }
  if (key === 'POST /coverage') return json(await coverage(env, readCoverageBody(await readJson(request))))
  if (key === 'POST /diagnostic') return json(await diagnostic(env, readQuizBody(await readJson(request))))
  if (key === 'POST /practice') return json(await practice(env, readQuizBody(await readJson(request))))
  return json({error: 'not found'}, 404)
}

async function readJson(request) {
  if (Number(request.headers.get('Content-Length') || 0) > MAX_BODY) throw new HttpError(413, 'body too large')
  const text = await request.text()
  if (text.length > MAX_BODY) throw new HttpError(413, 'body too large')
  try { return JSON.parse(text) } catch { throw new HttpError(400, 'invalid JSON') }
}

// No Origin (curl, server) gets no CORS headers. A browser origin must be a chrome
// extension, and one listed in ALLOWED_ORIGINS when that is set.
function corsHeaders(origin, env) {
  if (!origin) return {}
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)
  const ok = allowed.length ? allowed.includes(origin) : origin.startsWith('chrome-extension://')
  if (!ok) return null
  return {'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin'}
}
