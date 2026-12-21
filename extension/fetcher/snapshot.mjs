import {fileLinks} from './links.mjs'

export const STORAGE_KEY = 'snapshot'

// get(path) -> Promise<array>: all pages of a Canvas API GET, as the logged-in student.
// It throws an Error with .status on HTTP failure.
export async function fetchSnapshot(get, origin, now = new Date()) {
  const fetched_at = now.toISOString()
  const errors = []
  const raw = await get('/api/v1/courses?enrollment_type=student&enrollment_state=active&include[]=total_scores&per_page=100')
  const list = raw.filter(c => c.name && !c.access_restricted_by_date)
  const courses = await pool(list, 3, c => fetchCourse(get, origin, c, fetched_at))
  return {schema_version: 1, origin, fetched_at, courses, errors}
}

async function fetchCourse(get, origin, c, fetched_at) {
  const id = String(c.id), base = '/api/v1/courses/' + id
  const errors = []
  const safe = (label, p) => p.catch(e => { errors.push(label + ': ' + (e.status || e.message)); return [] })
  const [groups, modules] = await Promise.all([
    safe('assignment_groups', get(base + '/assignment_groups?include[]=assignments&include[]=submission&per_page=100')),
    safe('modules', get(base + '/modules?include[]=items&per_page=100')),
  ])
  // Canvas leaves out items on large modules; fetch those separately.
  await Promise.all(modules.filter(m => !Array.isArray(m.items)).map(async m => {
    m.items = await safe('module ' + m.id + ' items', get(base + '/modules/' + m.id + '/items?per_page=100'))
  }))

  const files = new Map()
  const addFile = (fid, course_id, name, source) => {
    fid = String(fid)
    const cid = course_id ?? id
    const f = files.get(fid) ?? {id: fid, name, download_url: `${origin}/courses/${cid}/files/${fid}/download`, html_url: `${origin}/courses/${cid}/files/${fid}`, sources: []}
    if (!f.sources.some(s => s.type === source.type && s.id === source.id)) f.sources.push(source)
    files.set(fid, f)
  }

  const assignment_groups = groups.map(g => ({
    id: String(g.id), name: g.name, position: g.position ?? null, group_weight: g.group_weight ?? null, rules: g.rules ?? null,
    assignments: (g.assignments ?? []).map(a => {
      const links = fileLinks(a.description, origin)
      for (const l of links) addFile(l.id, l.course_id, l.name, {type: 'assignment', id: String(a.id), name: a.name})
      const s = a.submission
      return {
        id: String(a.id), name: a.name, due_at: a.due_at ?? null, points_possible: a.points_possible ?? null,
        omit_from_final_grade: !!a.omit_from_final_grade, grading_type: a.grading_type ?? null,
        submission_types: a.submission_types ?? [], html_url: a.html_url ?? null,
        file_ids: links.map(l => l.id),
        submission: s ? {score: s.score ?? null, grade: s.grade ?? null, excused: s.excused ?? null, missing: s.missing ?? null,
          late: s.late ?? null, submitted_at: s.submitted_at ?? null, workflow_state: s.workflow_state ?? null} : null,
      }
    }),
  }))

  const outModules = modules.map(m => ({
    id: String(m.id), name: m.name, position: m.position ?? null,
    items: (m.items ?? []).map(i => {
      if (i.type === 'File' && i.content_id != null) addFile(i.content_id, null, i.title, {type: 'module_item', id: String(i.id), name: i.title})
      return {id: String(i.id), title: i.title, type: i.type, content_id: i.content_id != null ? String(i.content_id) : null,
        position: i.position ?? null, indent: i.indent ?? null, html_url: i.html_url ?? null, external_url: i.external_url ?? null}
    }),
  }))

  const enrollment = (c.enrollments ?? []).find(e => e.type === 'student') ?? c.enrollments?.[0]
  return {
    id, name: c.name, course_code: c.course_code ?? null, origin, html_url: `${origin}/courses/${id}`, fetched_at,
    apply_assignment_group_weights: !!c.apply_assignment_group_weights,
    current_score: enrollment?.computed_current_score ?? null,
    assignment_groups, modules: outModules, files: [...files.values()], errors,
  }
}

async function pool(items, size, fn) {
  const out = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({length: Math.min(size, items.length)}, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]) }
  }))
  return out
}
