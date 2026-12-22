// Posts the fixture course and files to a running Worker. Run: node scripts/smoke.mjs [base]
import {readFileSync} from 'node:fs'
import {algebraTopics} from './fake-quiz.mjs'
const base = process.argv[2] || 'http://127.0.0.1:8787'
const fx = n => readFileSync(new URL('../test/fixtures/' + n, import.meta.url))
const course = JSON.parse(fx('course.json'))
const files = [
  {id: '902', name: 'Cellular respiration slides.pptx', data: fx('cell-respiration.pptx').toString('base64')},
  {id: '903', name: 'Photosynthesis review.docx', data: fx('photosynthesis.docx').toString('base64')},
  {id: '904', name: 'Enzymes notes.pdf', data: fx('enzymes.pdf').toString('base64')},
]
const post = (path, body) => fetch(base + path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}).then(async r => [r.status, await r.json()])
console.log('health', await (await fetch(base + '/health')).json())
console.log('plan', ...(await post('/coverage/plan', {course, test_id: '502'})))
const [status, cov] = await post('/coverage', {course, test_id: '502', files})
console.log('coverage', status, JSON.stringify(cov, null, 2))

const algebra = JSON.parse(fx('algebra-course.json'))
const quizFiles = [
  {id: '911', name: '4.1-4.2 slides.pptx', data: fx('quadratics.pptx').toString('base64')},
  {id: '912', name: '4.1 Worksheet.pdf', data: fx('worksheet-4-1.pdf').toString('base64')},
  {id: '913', name: '4.2 Worksheet KEY.docx', data: fx('worksheet-key.docx').toString('base64')},
]
const quiz = {course: algebra, test_id: '701', topics: algebraTopics}
console.log('quiz plan', ...(await post('/coverage/plan', quiz)))
for (const path of ['/diagnostic', '/practice']) {
  const [st, out] = await post(path, {...quiz, files: quizFiles})
  console.log(path, st, JSON.stringify(out, null, 2))
}
