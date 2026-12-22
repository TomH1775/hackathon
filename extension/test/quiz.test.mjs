import test from 'node:test'
import assert from 'node:assert/strict'
import {readNumber, isRight, scoreDiagnostic} from '../lib/quiz.mjs'

test('reads typed numbers', () => {
  for (const [s, n] of [['5', 5], [' -2.5 ', -2.5], ['−3', -3], ['3/4', 0.75], ['-1/2', -0.5], ['1 1/2', 1.5], ['1,250', 1250], ['x = 7', 7], ['50%', 50], ['.5', 0.5]]) assert.equal(readNumber(s), n, s)
  for (const s of ['', 'abc', '1/0', '2x', '1 2', '1,2']) assert.equal(readNumber(s), null, s)
})

test('marks numbers, allowing honest rounding only', () => {
  const q = (answer, answer_value) => ({type: 'number', answer, answer_value})
  assert.ok(isRight(q('5', 5), '5.0'))
  assert.ok(!isRight(q('5', 5), '5.01'))
  assert.ok(isRight(q('2/3', 2 / 3), '0.67'))
  assert.ok(isRight(q('2/3', 2 / 3), '4/6'))
  assert.ok(!isRight(q('2/3', 2 / 3), '0.7'))
  assert.ok(isRight(q('0.67', 0.67), '2/3'))
  assert.ok(!isRight(q('2.5', 2.5), '3'))
  assert.ok(!isRight(q('5', 5), null))
})

test('a topic is missed if any question in it is wrong, skipped or blank', () => {
  const c = (id, topic) => ({id, topic, type: 'choice', answer_index: 1})
  const s = scoreDiagnostic([c('q1', 'A'), c('q2', 'A'), c('q3', 'B'), c('q4', 'C'), c('q5', 'D')], {q1: 1, q2: 0, q3: 1, q4: null})
  assert.equal(s.correct, 2)
  assert.deepEqual(s.missed, ['A', 'C', 'D'])
})
