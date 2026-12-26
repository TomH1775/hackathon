// Handwritten, offline lesson. Uses the same scoring, storage and review UI as Canvas.
const linear = 'Linear equations',
  powers = 'Exponents',
  roots = 'Square roots'
const choice = (id, topic, prompt, choices, index, solution) => ({
  id,
  topic,
  prompt,
  type: 'choice',
  choices,
  answer_index: index,
  answer: choices[index],
  solution,
  source: { url: '' },
  check: { method: 'demo' },
})
const number = (id, topic, prompt, value, solution) => ({
  id,
  topic,
  prompt,
  type: 'number',
  answer_value: value,
  answer: String(value),
  solution,
  source: { url: '' },
  check: { method: 'demo' },
})
const questions = [
  choice('a', linear, 'If 3x + 4 = 19, what is x?', ['3', '5', '7', '15'], 1, [
    'Subtract 4 from both sides to get 3x = 15.',
    'Divide both sides by 3. The answer is 5.',
  ]),
  number('b', powers, 'What is 2^3 + 1?', 9, ['Multiply 2 × 2 × 2 to get 8.', 'Add 1 to get 9.']),
  choice('c', roots, 'Which values solve x^2 = 16?', ['4 only', '−4 only', '−4 and 4', '8 and −8'], 2, [
    '4 × 4 = 16.',
    '(−4) × (−4) also equals 16. Both signs work.',
  ]),
]
const drills = {
  [linear]: [
    number('l1', linear, 'Solve 2x + 6 = 20 for x.', 7, [
      'Subtract 6 from both sides. That leaves 2x = 14.',
      'Divide by 2 to get x = 7.',
    ]),
    number('l2', linear, 'Solve 5x − 3 = 12 for x.', 3, [
      'Add 3 to both sides. Now 5x = 15.',
      'Divide by 5 to get x = 3.',
    ]),
  ],
  [powers]: [
    number('p1', powers, 'What is 3^2 + 2?', 11, ['Square 3 to get 9.', 'Add 2 to get 11.']),
    number('p2', powers, 'What is 4^2 − 1?', 15, [
      'Multiply 4 by 4 to get 16.',
      'Subtract 1 to get 15.',
    ]),
  ],
  [roots]: [
    number('r1', roots, 'Find the negative root of x^2 = 49.', -7, [
      '7 times 7 is 49.',
      'Choose −7 because the question asks for the negative root.',
    ]),
    choice('r2', roots, 'Which values solve x^2 = 25?', ['5 only', '−5 and 5', '−5 only'], 1, [
      'Both 5 and −5 square to 25.',
    ]),
  ],
}
export const demo = {
  course: { id: 'demo', demo: true },
  test: { id: 'algebra', name: 'Algebra warm-up' },
  coverage: { topics: Object.keys(drills).map((name) => ({ name })) },
}
export const demoServer = {
  async diagnostic() {
    return { questions, untested_topics: [] }
  },
  async practice(course, id, topic) {
    return { problems: drills[topic.name] }
  },
}
