import { isRight } from './quiz.mjs'

// Local calendar days, including when a daylight-saving transition occurs.
export function day(now = new Date(), offset = 0) {
  const d = new Date(now)
  d.setDate(d.getDate() + offset)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export const intervals = [1, 3, 7, 14, 30, 60]
export function rate(card, known, now = new Date()) {
  if (!known) {
    card.stage = 0
    card.due = day(now)
    card.misses = (card.misses || 0) + 1
  } else if (!card.due || card.due <= day(now)) {
    // Early extra practice must not leapfrog future reviews.
    card.stage = Math.min((card.stage || 0) + 1, intervals.length)
    card.due = day(now, intervals[card.stage - 1])
  }
  card.last = day(now)
}
export function makeDeck(name, pairs, id = crypto.randomUUID()) {
  return {
    id,
    name: name.trim().slice(0, 90) || 'My notes',
    cards: pairs.map(([q, a], i) => ({ q, a, id: i, stage: 0 })),
  }
}
export function migrate(deck, now = new Date()) {
  const lib = { decks: [], days: {}, goal: 10 }
  if (!deck?.list?.length) return lib
  const d = makeDeck(deck.name, deck.list, 'original')
  lib.decks.push(d)
  const missed = new Set(deck.again.map((x) => x[0]))
  for (const c of d.cards.slice(0, deck.i)) rate(c, !missed.has(c.q), now)
  const rest = d.cards.slice(deck.i)
  if (rest.length) lib.session = session(rest.map((c) => [d.id, c.id]))
  return lib
}
export function due(lib, now = new Date()) {
  return lib.decks
    .filter((d) => !d.archived)
    .flatMap((d) =>
      d.cards
        .filter((c) => !c.due || c.due <= day(now))
        .map((c) => ({ pair: [d.id, c.id], priority: c.due || '9999', misses: c.misses || 0 })),
    )
    .sort((a, b) => a.priority.localeCompare(b.priority) || b.misses - a.misses)
    .map((r) => r.pair)
}
export function session(pairs, mode = 'recall') {
  return { pairs, mode, i: 0, again: [], token: crypto.randomUUID() }
}
export function current(lib) {
  const s = lib.session
  const [id, index] = s.pairs[s.i]
  const deck = lib.decks.find((d) => d.id === id)
  return { deck, card: deck.cards.find((c) => c.id === index) }
}
export function record(lib, token, i, known, now = new Date()) {
  const s = lib.session
  if (!s || token !== s.token || s.i !== i || i >= s.pairs.length) return false
  const { deck, card } = current(lib)
  rate(card, known, now)
  if (!known) s.again.push(s.pairs[i])
  const log = (lib.days[day(now)] ??= { reviews: 0, known: 0 })
  log.reviews++
  if (known) log.known++
  s.i++
  if (s.i === s.pairs.length && s.mode === 'quiz') {
    lib.rounds = [
      ...(lib.rounds || []),
      {
        at: now.toISOString(),
        title: deck.name,
        correct: s.i - s.again.length,
        total: s.i,
        reviewCount: s.again.length,
      },
    ].slice(-20)
  }
  return true
}
export function shuffle(items, random = Math.random) {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
export const normalize = (text) =>
  text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.!?]+$/, '')
export function options(card, deck) {
  if (!card.a) return []
  const seen = new Set([normalize(card.a)])
  const others = shuffle(deck.cards).filter((c) => {
    if (!c.a || c.q === card.q || seen.has(normalize(c.a))) return false
    seen.add(normalize(c.a))
    return true
  })
  return others.length ? shuffle([card.a, ...others.slice(0, 3).map((c) => c.a)]) : []
}
export function mistakes(questions, answers) {
  return questions
    .filter((q) => !isRight(q, answers[q.id]))
    .map((q) => [q.prompt + (q.type === 'choice' ? '\n' + q.choices.join('  /  ') : ''), q.answer])
}
// Only accept plain study content. Never import IDs, URLs as navigation, or activity.
export function parseDeck(value) {
  const { name, cards } = JSON.parse(value) ?? {}
  if (
    typeof name !== 'string' ||
    !Array.isArray(cards) ||
    !cards.length ||
    cards.length > 100 ||
    !cards.every(
      (c) =>
        typeof c?.q === 'string' &&
        c.q.trim() &&
        c.q.length <= 2000 &&
        (c.a == null || (typeof c.a === 'string' && c.a.length <= 2000)),
    )
  )
    throw Error('Choose a Sprig deck with 1 to 100 cards.')
  return makeDeck(
    name,
    cards.map((c) => [c.q, c.a || null]),
  )
}
export function deadlines(snapshot, now = new Date()) {
  return (snapshot?.courses || [])
    .flatMap((course) =>
      course.assignment_groups.flatMap((g) =>
        g.assignments
          .filter((a) => {
            const s = a.submission
            return (
              a.due_at &&
              Number.isFinite(Date.parse(a.due_at)) &&
              !s?.excused &&
              !s?.submitted_at &&
              s?.score == null &&
              !['graded', 'pending_review', 'submitted'].includes(s?.workflow_state) &&
              (Date.parse(a.due_at) >= +now || s?.missing)
            )
          })
          .map((a) => ({ course, a, late: Date.parse(a.due_at) < +now })),
      ),
    )
    .sort((x, y) => Date.parse(x.a.due_at) - Date.parse(y.a.due_at))
}
// Model earned/possible points for graded work plus a single hypothetical mark.
// Do not guess which scores Canvas drops, or simulate pass/fail assignments.
export function forecast(course, id, percentage, rounded = true) {
  let found = false,
    weighted = course.apply_assignment_group_weights,
    total = 0,
    weight = 0
  if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) return null
  for (const g of course.assignment_groups) {
    if (g.rules?.drop_lowest || g.rules?.drop_highest) return null
    let earned = 0,
      possible = 0
    for (const a of g.assignments) {
      if (a.submission?.excused || a.omit_from_final_grade) continue
      let score = a.submission?.score
      if (a.id === id) {
        if (!(a.points_possible > 0) || ['pass_fail', 'not_graded'].includes(a.grading_type)) return null
        found = true
        score = (a.points_possible * percentage) / 100
      }
      if (!Number.isFinite(score) || a.points_possible == null) continue
      possible += a.points_possible
      earned += score
    }
    if (!possible) continue
    const w = weighted ? g.group_weight : possible
    if (!Number.isFinite(w) || w < 0) return null
    total += (w * earned) / possible
    weight += w
  }
  if (!found || !weight) return null
  const pct = (100 * total) / weight
  return rounded ? Math.round(pct * 10) / 10 : pct
}
// Minimum whole percent, using the unrounded model so 89.96 doesn't meet 90.
export function needed(course, id, target) {
  const floor = forecast(course, id, 0, false),
    ceiling = forecast(course, id, 100, false)
  if (floor == null || ceiling == null || !Number.isFinite(target) || target > ceiling + 1e-9)
    return null
  if (target <= floor + 1e-9) return 0
  return Math.min(100, Math.ceil((100 * (target - floor)) / (ceiling - floor) - 1e-9))
}
export function activity(all, now = new Date()) {
  const counts = {
    ...Object.fromEntries(Object.entries(all.library?.days || {}).map(([k, v]) => [k, v.reviews])),
  }
  const history = Object.entries(all)
    .filter(([k]) => k.startsWith('quiz:'))
    .flatMap(([key, r]) =>
      (r.history || []).map((h) => ({
        ...h,
        title: h.title || r.title || (key === 'quiz:demo:algebra' ? 'Algebra warm-up' : 'Canvas quiz'),
      })),
    )
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  for (const h of history) {
    const d = day(h.at)
    counts[d] = (counts[d] || 0) + h.total
  }
  // A deck quiz is already counted one rating at a time above.
  history.push(...(all.library?.rounds || []))
  history.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  let streak = 0
  const start = counts[day(now)] ? 0 : -1
  while (counts[day(now, start - streak)]) streak++
  const week = Array.from({ length: 7 }, (_, i) => ({
    day: day(now, i - 6),
    n: counts[day(now, i - 6)] || 0,
  }))
  return { history, week, streak, today: counts[day(now)] || 0 }
}
