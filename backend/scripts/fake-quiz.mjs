// Canned Gemini answers for the fictional algebra course, used by tests and mock-gemini.mjs.
// writer() and solver() include bad items on purpose, which the checks must drop.
const Q = {
  'Solving by factoring': [
    {q: 'Solve x^2 - 5x + 6 = 0.', choices: ['x = 2, x = 3', 'x = -2, x = -3', 'x = 1, x = 6', 'x = 5, x = 6'], math: {kind: 'solve', expression: 'x^2 - 5x + 6 = 0', variable: 'x'}, steps: ['Find two numbers that multiply to 6 and add to -5: -2 and -3.', 'Factor: (x - 2)(x - 3) = 0.', 'Set each factor to zero: x = 2, x = 3.'], src: ['911', 'slide 2']},
    {q: 'What is the larger solution of x^2 - 7x + 10 = 0?', a: '5', math: {kind: 'solve', expression: 'x^2 - 7x + 10 = 0', variable: 'x'}, steps: ['Factor: (x - 2)(x - 5) = 0.', 'The solutions are 2 and 5, so the larger is 5.'], src: ['912', 'page 1, #1']},
    {q: 'Which expression equals (x + 4)(x - 1)?', choices: ['x^2 + 3x - 4', 'x^2 - 3x - 4', 'x^2 + 5x - 4', 'x^2 + 3x + 4'], math: {kind: 'equivalent', expression: '(x+4)(x-1)'}, steps: ['Multiply: x^2 - x + 4x - 4.', 'Combine like terms: x^2 + 3x - 4.'], src: ['911', 'slide 1']},
    {q: 'What is the positive solution of x^2 = 49?', a: '7', math: {kind: 'solve', expression: 'x^2 = 49', variable: 'x'}, steps: ['Take the square root of both sides: x = 7 or x = -7.', 'The positive solution is 7.'], src: ['911', 'slide 1']},
    // Both calls agree on a wrong answer; the math check catches it.
    {q: 'Solve x^2 + x - 6 = 0.', choices: ['x = -2, x = 3', 'x = 1, x = 6', 'x = 2, x = 4', 'x = 0, x = 6'], math: {kind: 'solve', expression: 'x^2 + x - 6 = 0', variable: 'x'}, steps: ['x = -2, x = 3'], src: ['911', 'slide 1']},
  ],
  'The discriminant': [
    {q: 'What is the discriminant of 2x^2 + 3x - 5 = 0?', a: '49', math: {kind: 'evaluate', expression: '3^2 - 4*2*(-5)'}, steps: ['Use b^2 - 4ac with a = 2, b = 3, c = -5.', '9 + 40 = 49.'], src: ['911', 'slide 3']},
    {q: 'What does a negative discriminant tell you?', choices: ['Two complex solutions', 'One real solution', 'Two real solutions', 'No solutions of any kind'], ev: ['913', '#1', 'A negative discriminant means two complex solutions'], steps: ['The square root of a negative number is not real.', 'So there are two complex solutions.'], src: ['911', 'slide 3']},
    {q: 'What does a discriminant of zero tell you?', choices: ['One real solution', 'Two real solutions', 'Two complex solutions', 'The equation has no x term'], ev: ['913', '#2', 'A discriminant of zero means one real solution'], steps: ['The ± part of the formula is zero.', 'So there is one real solution.'], src: ['911', 'slide 3']},
    // The solver picks another choice.
    {q: 'Which value of c gives x^2 + 4x + c = 0 one real solution?', choices: ['4', '2', '8', '16'], math: {kind: 'none', expression: ''}, disagree: true, steps: ['16 - 4c = 0, so c = 4.'], src: ['911', 'slide 3']},
    // Quote that isn't in the key.
    {q: 'Which formula uses the discriminant?', choices: ['The quadratic formula', 'The distance formula', 'The slope formula', 'The midpoint formula'], ev: ['913', '#9', 'The quadratic formula uses it'], steps: ['The quadratic formula.'], src: ['911', 'slide 3']},
  ],
}
// Only offered when asked for practice, so a practice set has something new.
const PRACTICE = {
  'Solving by factoring': [
    {q: 'Solve x^2 + 7x + 12 = 0.', choices: ['x = -3, x = -4', 'x = 3, x = 4', 'x = 2, x = 6', 'x = -2, x = -6'], math: {kind: 'solve', expression: 'x^2 + 7x + 12 = 0', variable: 'x'}, steps: ['3 and 4 multiply to 12 and add to 7.', 'Factor: (x + 3)(x + 4) = 0.', 'x = -3 or x = -4.'], src: ['912', 'page 1, #2']},
    {q: 'What is the positive solution of x^2 - x - 20 = 0?', a: '5', math: {kind: 'solve', expression: 'x^2 - x - 20 = 0', variable: 'x'}, steps: ['Factor: (x - 5)(x + 4) = 0.', 'x = 5 or x = -4, so the positive one is 5.'], src: ['912', 'page 1, #3']},
    {q: 'What is the positive solution of 2x^2 - 3x - 2 = 0?', a: '2', math: {kind: 'solve', expression: '2x^2 - 3x - 2 = 0', variable: 'x'}, steps: ['Factor: (2x + 1)(x - 2) = 0.', 'x = -1/2 or x = 2, so the positive one is 2.'], src: ['911', 'slide 2']},
  ],
  'The discriminant': [
    {q: 'What is the discriminant of x^2 + 6x + 9 = 0?', a: '0', math: {kind: 'evaluate', expression: '6^2 - 4*1*9'}, steps: ['b^2 - 4ac = 36 - 36.', 'The discriminant is 0.'], src: ['911', 'slide 3']},
    {q: 'What is the discriminant of x^2 + 2x + 5 = 0?', a: '-16', math: {kind: 'evaluate', expression: '2^2 - 4*1*5'}, steps: ['b^2 - 4ac = 4 - 20.', 'The discriminant is -16.'], src: ['911', 'slide 3']},
    {q: 'For which k does x^2 + 6x + k = 0 have one real solution?', a: '9', math: {kind: 'solve', expression: '6^2 - 4k = 0', variable: 'k'}, steps: ['One real solution means 36 - 4k = 0.', 'So k = 9.'], src: ['911', 'slide 3']},
  ],
}
const all = [Q, PRACTICE].flatMap(o => Object.values(o).flat())

export function writer(text) {
  const topics = [...text.split('\nTopics:\n')[1].split('\n\n')[0].matchAll(/^\d+\. ([^:\n]+)/gm)].map(m => m[1])
  const avoid = text.split('Do not repeat these:\n')[1] ?? ''
  const bank = t => [...(text.includes('problems on this topic') ? PRACTICE[t] ?? [] : []), ...(Q[t] ?? [])]
  return {questions: topics.flatMap((t, i) => bank(t).filter(x => !avoid.includes(x.q)).map(x => ({
    topic: i + 1, type: x.choices ? 'choice' : 'number', prompt: x.q, choices: x.choices ?? [], answer_index: x.choices ? 0 : -1,
    answer: x.choices?.[0] ?? x.a, source: {file_id: x.src[0], where: x.src[1]},
  })))}
}

export function solver(text) {
  const blocks = text.split('\nQuestions:\n')[1].split(/\n\n(?=\[)/)
  return {solutions: blocks.map(b => {
    const [, id, q] = b.match(/^\[(\w+)\] (.*)/), x = all.find(x => x.q === q)
    const shown = [...b.matchAll(/^  (\d): (.*)$/gm)].map(m => m[2])
    const right = x.choices ? shown.indexOf(x.choices[0]) : -1
    return {
      id, steps: x.steps, answer_index: x.disagree ? (right + 1) % 4 : right, answer: x.choices?.[0] ?? x.a, one_right_answer: true,
      math: x.math ?? {kind: 'none', expression: ''}, evidence: {file_id: x.ev?.[0] ?? '', where: x.ev?.[1] ?? '', quote: x.ev?.[2] ?? ''},
    }
  })}
}

export const algebraTopics = [
  {name: 'Solving by factoring', summary: 'Set the equation to zero, factor, and solve each factor.', importance: 'high', sources: [{file_id: '911', where: 'slides 1-2'}, {file_id: '912', where: 'page 1'}]},
  {name: 'The discriminant', summary: 'b^2 - 4ac tells you how many solutions there are.', importance: 'medium', sources: [{file_id: '911', where: 'slide 3'}]},
]

// The canned answer for a generateContent request body.
export function answerFor(body, coverageBio) {
  const props = body.generationConfig.responseJsonSchema.properties, text = body.contents[0].parts[0].text
  if (props.questions) return writer(text)
  if (props.solutions) return solver(text)
  return text.includes('Algebra II') ? {topics: algebraTopics, notes: ''} : coverageBio
}
