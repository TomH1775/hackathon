import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  day,
  rate,
  makeDeck,
  migrate,
  due,
  record,
  session,
  options,
  parseDeck,
  activity,
  forecast,
  needed,
  deadlines,
  mistakes,
} from '../lib/study.mjs'
import { recall } from '../lib/recall.mjs'
const date = new Date(2026, 11, 31, 23, 58)
const pair = ['What is the square root of 9?', '3']
const create = () => makeDeck('Algebra', [pair, ['2 + 2', '4']], 'x')
test('completed deck quizzes enter history once without inflating the daily total', () => {
  const library = migrate()
  library.decks = [create()]
  const s = (library.session = session(due(library, date), 'quiz'))
  record(library, s.token, 0, false, date)
  record(library, s.token, 1, true, date)
  const { history, today } = activity({ library }, date)
  assert.equal(today, 2)
  assert.equal(history[0].correct, 1)
  assert.equal(history[0].reviewCount, 1)
})
test('target uses whole marks, handles unreachable goals and does not rely on rounded displays', () => {
  const c = course()
  assert.equal(needed(c, 'x', 90), 95)
  assert.equal(needed(c, 'x', 95), null)
  assert.equal(needed(c, 'x', 24), 0)
  assert.equal(needed(c, 'x', 94), 100)
  assert.equal(needed(c, 'x', 83.51), 86)
})
test('calendar dates cross year end, including on overdue review', () => {
  const c = create().cards[0]
  rate(c, true, date)
  assert.deepEqual([c.due, c.stage], ['2027-01-01', 1])
  rate(c, true, date)
  assert.equal(c.stage, 1)
  rate(c, true, new Date(2027, 0, 4))
  assert.equal(c.due, '2027-01-07')
  rate(c, false, new Date(2027, 0, 5))
  assert.equal(c.due, '2027-01-05')
  assert.equal(c.stage, 0)
})
test('old decks keep their place, completed answers and missed queue', () => {
  const d = migrate(
    { name: 'My cards', i: 2, list: [pair, ['a', 'b'], ['c', 'd']], again: [pair] },
    date,
  )
  assert.equal(d.decks[0].name, 'My cards')
  assert.equal(d.session.pairs[0][1], 2)
  assert.deepEqual(
    due(d, date).map((p) => p[1]),
    [0, 2],
  )
})
test('daily review ignores archived decks and puts overdue cards first', () => {
  const d = create()
  d.cards[1].due = '2025-01-01'
  assert.deepEqual(due({ decks: [d, { ...d, archived: true }] }, date), [
    ['x', 1],
    ['x', 0],
  ])
})
test('double click or stale session cannot rate the next card', () => {
  const l = migrate()
  l.decks = [create()]
  const s = (l.session = session(due(l, date)))
  assert.ok(record(l, s.token, 0, false, date))
  assert.equal(record(l, s.token, 0, true, date), false)
  assert.equal(record(l, 'stale', 1, true, date), false)
  assert.ok(record(l, s.token, 1, true, date))
  assert.deepEqual(s.again, [['x', 0]])
  assert.deepEqual(l.days[day(date)], { reviews: 2, known: 1 })
  assert.deepEqual(due(l, date), [['x', 0]])
})
test('choices keep the correct answer once and skip blanks and duplicate answers', () => {
  const d = makeDeck('Q', [pair, ['B', '3.'], ['C', ''], ['D', '6']])
  assert.deepEqual(options(d.cards[0], d).sort(), ['3', '6'])
  assert.deepEqual(options(d.cards[2], d), [])
})
test('only wrong or skipped questions become cards', () => {
  const qs = [
    { id: 1, prompt: 'Area?', type: 'choice', choices: ['4', '5'], answer: '4', answer_index: 0 },
    { id: 2, prompt: 'Ten?', type: 'number', answer: '10', answer_value: 10 },
  ]
  assert.deepEqual(mistakes(qs, { 1: 0, 2: null }), [['Ten?', '10']])
})
test('import ignores stored state, validates shape and builds independent IDs', () => {
  const raw = JSON.stringify({ ...create(), archived: true })
  const imported = parseDeck(raw)
  assert.notEqual(imported.id, 'x')
  assert.equal(imported.archived, undefined)
  assert.equal(imported.cards.length, 2)
  assert.throws(() => parseDeck('{"name":"d","cards":[{"q":42}]}'))
  assert.throws(() => parseDeck('{"name":"d","cards":[]}'))
})
test('note pairs handle punctuation, multiline Q&A and duplicates', () => {
  const cards = recall('Q: What is 1.5 + 0.5?\r\nA: 2\r\nSky :: blue\nsky :: blue')
  assert.deepEqual(cards, [
    ['What is 1.5 + 0.5?', '2'],
    ['Sky', 'blue'],
  ])
})
test('activity uses the local calendar and includes finished quizzes', () => {
  const data = {
    library: { days: { [day(date, -1)]: { reviews: 5 }, [day(date, -2)]: { reviews: 2 } } },
    'quiz:1:2': { history: [{ at: date.toISOString(), total: 3, correct: 2 }] },
  }
  const a = activity(data, date)
  assert.equal(a.streak, 3)
  assert.equal(a.today, 3)
  assert.deepEqual(
    a.week.map((w) => w.n),
    [0, 0, 0, 0, 2, 5, 3],
  )
  assert.equal(activity(data, new Date(2027, 0, 1)).streak, 3)
  assert.equal(activity(data, new Date(2027, 0, 2)).streak, 0)
})
const course = () => ({
  apply_assignment_group_weights: true,
  assignment_groups: [
    { group_weight: 70, assignments: [{ id: 'x', points_possible: 100, due_at: '2027-01-03' }] },
    {
      group_weight: 30,
      assignments: [{ id: 'y', points_possible: 10, submission: { score: 8 }, due_at: '2027-01-01' }],
    },
  ],
})
test('planner hides completed and excused work, sorts missing assignments first', () => {
  const c = course()
  const add = (submission) =>
    c.assignment_groups[1].assignments.push({ due_at: '2026-10-02', submission })
  add({ missing: true })
  add({ excused: true, missing: true })
  add({ workflow_state: 'submitted', missing: true })
  const pending = deadlines({ courses: [c] }, date)
  assert.equal(pending.length, 2)
  assert.ok(pending[0].late)
  assert.equal(pending[1].a.id, 'x')
})
test('weighted and points forecasts differ and do not mutate grades', () => {
  const c = course()
  assert.equal(forecast(c, 'x', 100), 94)
  assert.equal(forecast(c, 'x', 0), 24)
  c.apply_assignment_group_weights = false
  assert.equal(forecast(c, 'x', 100), 98.2)
  assert.equal(c.assignment_groups[0].assignments[0].submission, undefined)
})
test('unavailable or unreliable forecasts are hidden', () => {
  const c = course()
  assert.equal(forecast(c, 'unknown', 80), null)
  assert.equal(forecast(c, 'x', 101), null)
  c.assignment_groups[0].rules = { drop_lowest: 1 }
  assert.equal(forecast(c, 'x', 85), null)
})
