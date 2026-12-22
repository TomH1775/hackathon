import {HttpError} from './http.mjs'
import {attachFiles, outline, readCoverageBody} from './coverage.mjs'
import {planTopicFiles} from './select.mjs'
import {makeQuestions, pickSpread} from './questions.mjs'

export const DIAGNOSTIC = {min: 5, max: 8}
export const PRACTICE = {min: 3, max: 5}
const MAX_TOPICS = 15

const RANK = {high: 0, medium: 1, low: 2}

// 5 to 8 checked questions across the test's topics, most important first.
export async function diagnostic(env, {course, test_id, topics, files, avoid}, opts = {}) {
  const ctx = context(env, course, test_id, topics, files, opts)
  const ranked = [...topics].sort((a, b) => (RANK[a.importance] ?? 1) - (RANK[b.importance] ?? 1)).slice(0, DIAGNOSTIC.max)
  const per = Math.max(1, Math.ceil(12 / ranked.length)) // spares, since some won't pass the checks
  const {picked, dropped, model} = await rounds(ctx, ranked, DIAGNOSTIC,
    `Write ${per} question${per > 1 ? 's' : ''} for every topic, ${per * ranked.length} in all. This is a quick check of what the student already knows: each takes under a minute.`, avoid)
  return {
    schema_version: 1, course_id: course.id, test_id: ctx.testId, generated_at: ctx.at, model,
    questions: picked,
    untested_topics: topics.map(t => t.name).filter(n => !picked.some(q => q.topic === n)),
    dropped, short: picked.length < DIAGNOSTIC.min, files: ctx.report,
  }
}

// 3 to 5 checked problems for each topic the student missed.
export async function practice(env, {course, test_id, topics, files, avoid}, opts = {}) {
  const ctx = context(env, course, test_id, topics, files, opts)
  const out = []
  let model = null
  // One topic at a time: each call carries the files, and a Worker has 128 MB.
  for (const t of topics) {
    const r = await rounds(ctx, [t], PRACTICE, 'Write 6 problems on this topic, from easiest to hardest. The student just missed it, so start with the basic skill.', avoid)
    model = r.model
    out.push({topic: t.name, problems: r.picked, dropped: r.dropped, short: r.picked.length < PRACTICE.min})
  }
  return {schema_version: 1, course_id: course.id, test_id: ctx.testId, generated_at: ctx.at, model, topics: out, files: ctx.report}
}

// Generates once, and once more if too few questions passed their checks.
async function rounds(ctx, topics, {min, max}, ask, avoid = []) {
  let pool = [], dropped = [], model
  for (let i = 0; i < 2; i++) {
    const r = await makeQuestions(ctx, {topics, ask, avoid: [...avoid, ...pool.map(q => q.prompt)]})
    model = r.model
    pool = pool.concat(r.accepted)
    dropped = dropped.concat(r.rejected.map(x => x.reason))
    if (pool.length >= min) break
  }
  const picked = pickSpread(pool, topics, {min, max}).map((q, i) => ({...q, id: 'q' + (i + 1), source: link(q.source, ctx.known)}))
  return {picked, dropped, model}
}

const link = (s, known) => ({file_id: s.file_id, file_name: known.get(s.file_id).name, url: known.get(s.file_id).html_url ?? known.get(s.file_id).download_url, where: s.where})

function context(env, course, testId, topics, files, {fetchImpl, now = new Date(), random}) {
  const p = planTopicFiles(course, testId, topics)
  const {known, parts, report} = attachFiles(course, p.files, files)
  const used = report.filter(r => r.status === 'used').map(r => ({id: r.id, name: known.get(r.id).name}))
  // Without files there is nothing to write from, link to or check against.
  if (!used.length) throw new HttpError(422, 'none of the course files for these topics could be read')
  return {env, fetchImpl, random, known, parts, report, used, intro: outline(course, p), testId: p.test.id, at: now.toISOString()}
}

export function readTopics(topics) {
  if (!Array.isArray(topics) || !topics.length || topics.length > MAX_TOPICS) throw new HttpError(400, `topics must be a list of 1 to ${MAX_TOPICS}`)
  return topics.map(t => {
    if (typeof t?.name !== 'string' || !t.name.trim() || (t.sources != null && !Array.isArray(t.sources))) throw new HttpError(400, 'each topic needs a name')
    return {name: t.name.slice(0, 200), summary: String(t.summary ?? '').slice(0, 600), importance: t.importance, sources: (t.sources ?? []).filter(s => s?.file_id)}
  })
}

export function readQuizBody(body) {
  const base = readCoverageBody(body)
  const avoid = Array.isArray(body.avoid) ? body.avoid.filter(p => typeof p === 'string').slice(0, 40).map(p => p.slice(0, 500)) : []
  return {...base, topics: readTopics(body.topics), avoid}
}
