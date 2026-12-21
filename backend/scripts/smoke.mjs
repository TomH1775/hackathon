// Posts the fixture course and files to a running Worker. Run: node scripts/smoke.mjs [base]
import {readFileSync} from 'node:fs'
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
