import {HttpError} from './http.mjs'

export const MAX_FILES = 12
const IS_TEST = /^(?!.*(review|study guide|test day)).*(test|quiz|exam|midterm|final\b)/i

// The assignment for test_id plus where it sits in the course.
export function findTest(course, testId) {
  for (const g of course.assignment_groups ?? []) {
    const a = (g.assignments ?? []).find(a => a.id === String(testId))
    if (a) return {assignment: a, group: g}
  }
  throw new HttpError(404, `test ${testId} not in course ${course.id}`)
}

// Percent of the final grade this assignment is worth, or null if unknown.
export function gradeShare(course, group, a) {
  if (a.points_possible == null || a.omit_from_final_grade) return null
  const pts = as => as.filter(x => !x.omit_from_final_grade && x.points_possible).reduce((s, x) => s + x.points_possible, 0)
  if (course.apply_assignment_group_weights) {
    const gp = pts(group.assignments)
    return group.group_weight == null || !gp ? null : round(group.group_weight * a.points_possible / gp)
  }
  const all = pts(course.assignment_groups.flatMap(g => g.assignments))
  return all ? round(100 * a.points_possible / all) : null
}
const round = n => Math.round(n * 10) / 10

const byPosition = ms => [...ms].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))

// Index of the module that links this assignment (Assignment or Quiz item), else -1.
function moduleIndex(modules, a) {
  return modules.findIndex(m => m.items.some(i =>
    (i.type === 'Assignment' && i.content_id === a.id) || ((i.type === 'Assignment' || i.type === 'Quiz') && i.title.trim() === a.name.trim())))
}

// Which files the test most likely covers, best first:
// files linked from the test itself, then files in the test's module and the modules
// back to (not including) the previous test's module. Without module placement,
// files linked from assignments due since the previous test.
export function planFiles(course, testId, max = MAX_FILES) {
  const {assignment: test, group} = findTest(course, testId)
  const modules = byPosition(course.modules ?? [])
  const all = course.assignment_groups.flatMap(g => g.assignments)
  const due = a => a.due_at ? Date.parse(a.due_at) : null
  const prevTest = test.due_at && all
    .filter(a => a.id !== test.id && IS_TEST.test(a.name) && due(a) != null && due(a) < due(test))
    .sort((a, b) => due(b) - due(a))[0]

  const ids = []
  const add = id => { if (!ids.includes(id)) ids.push(id) }
  for (const id of test.file_ids ?? []) add(id)

  const ti = moduleIndex(modules, test)
  const pi = prevTest ? moduleIndex(modules, prevTest) : -1
  let windowModules = []
  if (ti >= 0) windowModules = modules.slice(pi >= 0 && pi < ti ? pi + 1 : 0, ti + 1).reverse()
  const fileOfItem = new Map(course.files.flatMap(f => f.sources.filter(s => s.type === 'module_item').map(s => [s.id, f.id])))
  for (const m of windowModules) for (const i of m.items) if (fileOfItem.has(i.id)) add(fileOfItem.get(i.id))

  if (ti < 0) {
    const from = prevTest ? due(prevTest) : -Infinity
    const between = all.filter(a => a.id !== test.id && due(a) != null && due(a) > from && due(a) <= (due(test) ?? Infinity))
    for (const a of between.sort((a, b) => due(b) - due(a))) for (const id of a.file_ids ?? []) add(id)
  }

  const known = new Map(course.files.map(f => [f.id, f]))
  const files = ids.filter(id => known.has(id)).slice(0, max).map(id => known.get(id))
  return {test, group, prevTest: prevTest ?? null, windowModules: windowModules.reverse(), files}
}

// Teachers name keys all sorts of ways: "4.3 KEY.pdf", "Unit 4 review answers", "WS_solutions".
// "Key terms" and "solutions of equations" are lesson titles, not keys.
export function isAnswerKey(name) {
  const n = String(name ?? '').replace(/[_\-.]+/g, ' ').toLowerCase()
  if (/\banswers?\b|\banskey\b|\bsolns?\b/.test(n)) return true
  if (/\bkey\b(?! (terms?|concepts?|ideas?|vocab\w*|points?|words?|features?|skills?))/.test(n)) return true
  return /\bsolutions\b(?! (of|to|and)\b)/.test(n) && /\b(ws|worksheet|review|hw|homework|quiz|practice|guide|packet|test)\b/.test(n)
}

const MAX_KEYS = 5

// Files for questions on these topics: what the topics cite, then answer keys from the
// test's own window. Keys keep a few slots so citations can't push them all out.
export function planTopicFiles(course, testId, topics, max = MAX_FILES) {
  const p = planFiles(course, testId, Infinity)
  const known = new Map(course.files.map(f => [f.id, f]))
  const cited = [...new Set(topics.flatMap(t => (t.sources ?? []).map(s => String(s.file_id))))].filter(id => known.has(id)).map(id => known.get(id))
  const base = cited.length ? cited : p.files.filter(f => !isAnswerKey(f.name))
  const keys = p.files.filter(f => isAnswerKey(f.name) && !base.includes(f)).slice(0, MAX_KEYS)
  return {...p, files: [...base.slice(0, max - keys.length), ...keys]}
}
