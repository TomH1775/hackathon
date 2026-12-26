import test from 'node:test'
import assert from 'node:assert/strict'
import { checkAnswer } from '../src/questions.mjs'
function solve(prompt, answer, expression = 'x^2 = 9') {
  const q = { type: 'choice', prompt, choices: [answer, '0', '1', '9'], answer_index: 0, answer }
  const s = {
    steps: ['Solve'],
    answer_index: 0,
    answer,
    one_right_answer: true,
    math: { kind: 'solve', expression, variable: 'x' },
  }
  return checkAnswer(q, s, { used: [], texts: new Map() })
}
test('incomplete quadratic answer is rejected even without a correct alternative', () => {
  for (const x of ['3', '3, 3', '-3'])
    assert.equal(solve('Give all solutions.', x).reason, 'incomplete solution')
  assert.equal(solve('Find both roots', '2', '(x-2)(x-3)=0').reason, 'incomplete solution')
})
test('both roots, a requested positive root and a repeated root are allowed', () => {
  assert.equal(solve('Find both roots', '±3').check.method, 'math')
  assert.equal(solve('Give the positive root', '3').check.method, 'math')
  assert.equal(solve('Give all solutions', '3', '(x-3)^2=0').check.method, 'math')
})
