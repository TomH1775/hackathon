import {test} from 'node:test'
import assert from 'node:assert/strict'
import {valueOf, valuesOf, equivalent, fits, onlyChoiceFits} from '../src/mathcheck.mjs'

test('reads numbers the way students and models write them', () => {
  assert.equal(valueOf('3/4'), 0.75)
  assert.equal(valueOf('x = −7'), -7)
  assert.equal(valueOf('1,250'), 1250)
  assert.equal(valueOf('2³'), 8)
  assert.ok(Math.abs(valueOf('2√5') - 4.4721) < 1e-3)
  assert.equal(valueOf('log(8, 2)'), 3)
  assert.deepEqual(valuesOf('x = 2 or x = -3'), [2, -3])
  assert.deepEqual(valuesOf('±3'), [3, -3])
  assert.equal(valuesOf('no solution'), null)
  assert.equal(valueOf('5 cm'), null)
})

test('only plain math runs', () => {
  for (const s of ['import("fs")', 'evaluate("1+1")', 'f(x)=x', 'a.b', '[1,2]', '"x"', '1;2', 'constructor', '9999!', 'combinations(1000000, 500000)', '1+'.repeat(200) + '1'])
    assert.equal(valueOf(s), null, s)
})

test('evaluate', () => {
  assert.equal(fits({kind: 'evaluate', expression: '3*2^4'}, '48'), true)
  assert.equal(fits({kind: 'evaluate', expression: '3*2^4'}, '96'), false)
  assert.equal(fits({kind: 'evaluate', expression: '2/3'}, '0.67'), true, 'rounded')
  assert.equal(fits({kind: 'evaluate', expression: '2/3'}, '0.66'), false)
  assert.equal(fits({kind: 'evaluate', expression: '2/3'}, '1'), false, 'whole numbers are exact')
  assert.equal(fits({kind: 'evaluate', expression: 'mitosis'}, '4'), null)
})

test('solve substitutes roots, and rejects extraneous ones', () => {
  const eq = expression => ({kind: 'solve', expression, variable: 'x'})
  assert.equal(fits(eq('x^2 - 5x + 6 = 0'), '2, 3'), true)
  assert.equal(fits(eq('x^2 - 5x + 6 = 0'), '-2, -3'), false)
  assert.equal(fits(eq('x(x-1) = 6'), 'x = 3, x = -2'), true)
  assert.equal(fits(eq('sqrt(x+6) = x'), '3'), true)
  assert.equal(fits(eq('sqrt(x+6) = x'), '3, -2'), false)
  assert.equal(fits(eq('log(x, 2) + log(x-2, 2) = 3'), '-2'), false)
  assert.equal(fits(eq('x^2 = -4'), '2i, -2i'), true)
  assert.equal(fits(eq('x^2 = 10'), '3.16'), true, 'rounded root')
  assert.equal(fits(eq('x^2 = 10'), '3.17'), false)
  assert.equal(fits(eq('x + y = 3'), '1'), null)
})

test('equivalent expressions', () => {
  assert.equal(equivalent('(x+2)(x-3)', 'x^2 - x - 6'), true)
  assert.equal(equivalent('(x+2)(x-3)', 'x^2 + x - 6'), false)
  assert.equal(equivalent('sqrt(12)', '2sqrt(3)'), true)
  assert.equal(equivalent('(a+b)^2', 'a^2 + b^2'), false)
  assert.equal(equivalent('x^2', 'the parabola'), null)
})

test('multiple choice: exactly one choice may fit', () => {
  const s = {kind: 'solve', expression: 'x^2 = 9', variable: 'x'}
  assert.equal(onlyChoiceFits(s, ['3, -3', '3', '-3', '9'], 0), true)
  assert.equal(onlyChoiceFits(s, ['3, -3', '3', '-3', '9'], 1), false, 'missed a root')
  assert.equal(onlyChoiceFits({kind: 'evaluate', expression: '1/2'}, ['1/2', '0.5', '2', '3'], 0), false)
  assert.equal(onlyChoiceFits({kind: 'evaluate', expression: '1/2'}, ['1/2', 'none', '2', '3'], 0), true)
})
