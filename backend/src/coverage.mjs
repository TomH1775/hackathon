import {HttpError} from './http.mjs'
import {generateJson} from './gemini.mjs'
import {filesToParts} from './files.mjs'
import {planFiles, planTopicFiles, gradeShare, MAX_FILES} from './select.mjs'

// What Gemini must return. Uses only keywords Gemini's structured output supports.
export const MODEL_SCHEMA = {
  type: 'object',
  properties: {
    topics: {
      type: 'array', maxItems: 15,
      items: {
        type: 'object',
        properties: {
          name: {type: 'string', description: 'Short topic name as a student would say it.'},
          summary: {type: 'string', description: 'One or two sentences on what to know for the test.'},
          importance: {type: 'string', enum: ['high', 'medium', 'low']},
          sources: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                file_id: {type: 'string', description: 'id from the FILE header.'},
                where: {type: 'string', description: 'Slide or page numbers, e.g. "slides 3-5".'},
              },
              required: ['file_id'],
            },
          },
        },
        required: ['name', 'summary', 'importance', 'sources'],
      },
    },
    notes: {type: 'string', description: 'Caveats, e.g. gaps in the material. Empty if none.'},
  },
  required: ['topics'],
}

const SYSTEM = `You help a student prepare for one upcoming test in a Canvas course.
From the course outline and the attached course files, list the topics the test most likely covers.
Ground every topic in the files: cite the file id from its FILE header and the slide or page numbers.
Rank importance by how much class material covers it and whether the outline points at it.
Do not invent topics that the material does not support. If there are no files, infer cautiously from titles, cite no sources, and say so in notes.
Write for a student: plain words, no filler.`

// With topics, plans the files for a diagnostic or practice set: the files those topics
// cite plus the teacher's answer keys.
export function plan(course, testId, topics) {
  const p = topics?.length ? planTopicFiles(course, testId, topics) : planFiles(course, testId)
  return {
    course_id: course.id,
    test_id: p.test.id,
    max_files: MAX_FILES,
    files: p.files.map(f => ({id: f.id, name: f.name, download_url: f.download_url})),
  }
}

// Matches sent files to the snapshot. Returns Gemini parts and what happened to each file.
export function attachFiles(course, planned, files) {
  const known = new Map(course.files.map(f => [f.id, f]))
  const {parts, report} = filesToParts(files.filter(f => known.has(String(f.id))).slice(0, MAX_FILES))
  for (const f of files) if (!known.has(String(f.id))) report.push({id: String(f.id), name: String(f.name ?? f.id), status: 'skipped', reason: 'not in snapshot'})
  for (const f of planned) if (!files.some(s => String(s.id) === f.id)) report.push({id: f.id, name: f.name, status: 'missing'})
  return {known, parts, report}
}

export async function coverage(env, {course, test_id, files = []}, {fetchImpl, now = new Date()} = {}) {
  const p = planFiles(course, test_id)
  const {known, parts: fileParts, report} = attachFiles(course, p.files, files)
  const used = report.filter(r => r.status === 'used')
  const parts = [{text: outline(course, p)}, ...fileParts]
  if (!used.length) parts.push({text: 'No course files could be read for this test.'})
  const {json, model} = await generateJson(env, {system: SYSTEM, parts, schema: MODEL_SCHEMA}, fetchImpl)

  const usedIds = new Set(used.map(r => r.id))
  const topics = (Array.isArray(json.topics) ? json.topics : []).filter(t => t?.name).map(t => ({
    name: String(t.name),
    summary: String(t.summary ?? ''),
    importance: ['high', 'medium', 'low'].includes(t.importance) ? t.importance : 'medium',
    sources: (t.sources ?? []).filter(s => usedIds.has(String(s?.file_id))).map(s => ({
      file_id: String(s.file_id), file_name: known.get(String(s.file_id)).name, where: s.where || null,
    })),
  }))

  return {
    schema_version: 1,
    course_id: course.id,
    test: {id: p.test.id, name: p.test.name, due_at: p.test.due_at, points_possible: p.test.points_possible,
      group_name: p.group.name, grade_share_pct: gradeShare(course, p.group, p.test)},
    generated_at: now.toISOString(),
    model,
    based_on: used.length ? 'files' : 'titles_only',
    topics,
    files: report,
    notes: json.notes || null,
  }
}

export function outline(course, p) {
  const lines = [`Course: ${course.name}${course.course_code ? ` (${course.course_code})` : ''}`,
    `Test: ${p.test.name}; due ${p.test.due_at ?? 'unknown'}; ${p.test.points_possible ?? '?'} points; group "${p.group.name}"`]
  if (p.prevTest) lines.push(`Previous test: ${p.prevTest.name}, due ${p.prevTest.due_at}. Material before it is probably not on this test.`)
  if (p.windowModules.length) {
    lines.push('Modules since the previous test:')
    for (const m of p.windowModules) lines.push(`- ${m.name}: ` + m.items.filter(i => i.type !== 'SubHeader').map(i => i.title).join('; '))
  } else {
    lines.push('Module outline:')
    for (const m of course.modules ?? []) lines.push(`- ${m.name}`)
  }
  return lines.join('\n')
}

// Minimal shape checks; the extension is the only intended client.
export function readCoverageBody(body, {needFiles = true} = {}) {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'JSON body required')
  const {course, test_id, files} = body
  if (!course || typeof course !== 'object' || !/^[0-9]+$/.test(String(course.id ?? '')) || !Array.isArray(course.assignment_groups) || !Array.isArray(course.files) || !Array.isArray(course.modules))
    throw new HttpError(400, 'course must be a CourseSnapshot')
  if (!/^[0-9]+$/.test(String(test_id ?? ''))) throw new HttpError(400, 'test_id must be a Canvas id')
  if (needFiles && files != null) {
    if (!Array.isArray(files) || files.length > MAX_FILES * 2) throw new HttpError(400, `files must be an array of at most ${MAX_FILES * 2}`)
    for (const f of files) if (!f || !/^[0-9]+$/.test(String(f.id)) || ![f.data, f.text, f.uri].some(v => typeof v === 'string')) throw new HttpError(400, 'each file needs id and one of uri, text or data')
  }
  return {course, test_id: String(test_id), files: files ?? []}
}
