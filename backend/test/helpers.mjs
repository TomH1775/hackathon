import {readFileSync} from 'node:fs'
import Ajv from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'

export const fx = n => readFileSync(new URL('fixtures/' + n, import.meta.url))
export const b64 = n => fx(n).toString('base64')
export const course = () => JSON.parse(fx('course.json'))
export const geminiReply = obj => new Response(JSON.stringify({candidates: [{content: {parts: [{text: JSON.stringify(obj)}]}, finishReason: 'STOP'}]}))

const ajv = new Ajv({strict: false, allErrors: true})
addFormats(ajv)
const load = p => JSON.parse(readFileSync(new URL(p, import.meta.url)))
export const validCoverage = ajv.compile(load('../schema/coverage.json'))
export const validSnapshot = ajv.compile(load('../../extension/schema/course-snapshot.json'))

// The files the extension would send for the fixture course.
export const sentFiles = () => [
  {id: '902', name: 'Cellular respiration slides', mime_type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', data: b64('cell-respiration.pptx')},
  {id: '903', name: 'Photosynthesis review.docx', data: b64('photosynthesis.docx')},
  {id: '904', name: 'Enzymes notes', mime_type: 'application/pdf', data: b64('enzymes.pdf')},
]

const quizSchema = load('../schema/quiz.json')
ajv.addSchema(quizSchema)
export const validDiagnostic = ajv.compile({$ref: quizSchema.$id + '#/$defs/Diagnostic'})
export const validPractice = ajv.compile({$ref: quizSchema.$id + '#/$defs/PracticeSet'})

export const algebra = () => JSON.parse(fx('algebra-course.json'))
export const algebraFiles = () => [
  {id: '911', name: '4.1-4.2 slides', mime_type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', data: b64('quadratics.pptx')},
  {id: '912', name: '4.1 Worksheet', mime_type: 'application/pdf', data: b64('worksheet-4-1.pdf')},
  {id: '913', name: '4.2 Worksheet KEY.docx', data: b64('worksheet-key.docx')},
]
