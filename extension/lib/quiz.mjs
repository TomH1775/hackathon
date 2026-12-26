// Quiz logic with no Chrome APIs: marking answers and working out missed topics.

export const quizKey = (courseId, testId) => `quiz:${courseId}:${testId}`
export const SKIPPED = null // stored when the student picks "I don't know"

// "3/4", "-2.5", "1,250", "x = 7", "50%" -> number, or null if it isn't one.
export function readNumber(text) {
  const s = String(text ?? '').trim().replace(/[−–]/g, '-').replace(/^[a-z]\s*=\s*/i, '').replace(/^\$/, '').replace(/\s*%$/, '').replace(/,(?=\d{3}\b)/g, '')
  const num = String.raw`(?:\d+\.?\d*|\.\d+)`
  let m
  if ((m = s.match(new RegExp(`^(-?)\\s*(\\d+)\\s+(\\d+)\\s*/\\s*(\\d+)$`)))) return +m[4] ? (m[1] ? -1 : 1) * (+m[2] + m[3] / m[4]) : null
  if ((m = s.match(new RegExp(`^(-?\\s*${num})\\s*/\\s*(-?${num})$`)))) return +m[2] ? m[1].replace(/\s/g, '') / m[2] : null
  return new RegExp(`^-?\\s*${num}$`).test(s) ? Number(s.replace(/\s/g, '')) : null
}

const decimals = s => String(s).trim().match(/\.(\d+)\s*%?$/)?.[1].length ?? 0

// answer: choice index, typed text, or SKIPPED.
export function isRight(q, answer) {
  if (answer === SKIPPED || answer === undefined) return false
  if (q.type === 'choice') return answer === q.answer_index
  const got = readNumber(answer), want = q.answer_value
  if (got == null) return false
  if (Math.abs(got - want) <= 1e-9 * Math.max(1, Math.abs(want))) return true
  // Rounded to at least 2 decimals, or as many as the answer itself shows.
  const typed = decimals(answer), shown = decimals(q.answer)
  const places = String(answer).includes('/') ? shown : typed
  return places > 0 && places >= Math.min(2, shown || 2) && Math.abs(got - want) <= 0.5 * 10 ** -places + 1e-9
}

// A topic is missed if any of its questions was wrong or skipped.
export function scoreDiagnostic(questions, answers) {
  const topics = new Map()
  let correct = 0
  for (const q of questions) {
    const right = isRight(q, answers[q.id])
    if (right) correct++
    const t = topics.get(q.topic) ?? {name: q.topic, correct: 0, total: 0}
    t.total++
    if (right) t.correct++
    topics.set(q.topic, t)
  }
  const list = [...topics.values()].map(t => ({...t, missed: t.correct < t.total}))
  return {correct, total: questions.length, topics: list, missed: list.filter(t => t.missed).map(t => t.name)}
}

// What a check's method means, in words for the student.
export function checkLabel(c) {
  if (c.method === 'demo') return 'Sprig sample problem · offline'
  if (c.method === 'math') return 'Answer checked by calculation'
  const at = c.file_name + (c.where ? `, ${c.where}` : '')
  return c.method === 'answer_key' ? `Answer checked against ${at}` : `Answer comes from ${at}. No answer key covers it.`
}
