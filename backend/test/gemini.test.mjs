import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generateJson} from '../src/gemini.mjs'

const reply = obj => new Response(JSON.stringify({candidates: [{content: {parts: [{text: JSON.stringify(obj)}]}, finishReason: 'STOP'}], usageMetadata: {totalTokenCount: 7}}))

test('sends schema, key header and parts; parses JSON', async () => {
  let seen
  const fake = async (url, init) => { seen = {url, init, body: JSON.parse(init.body)}; return reply({a: 1}) }
  const out = await generateJson({GEMINI_API_KEY: 'k', GEMINI_MODEL: 'm1'}, {system: 'sys', parts: [{text: 'hi'}], schema: {type: 'object'}}, fake)
  assert.deepEqual(out.json, {a: 1})
  assert.equal(out.model, 'm1')
  assert.equal(seen.url, 'https://generativelanguage.googleapis.com/v1beta/models/m1:generateContent')
  assert.equal(seen.init.headers['x-goog-api-key'], 'k')
  assert.ok(!seen.url.includes('key='), 'key never in the URL')
  assert.equal(seen.body.generationConfig.responseMimeType, 'application/json')
  assert.deepEqual(seen.body.generationConfig.responseJsonSchema, {type: 'object'})
  assert.equal(seen.body.systemInstruction.parts[0].text, 'sys')
})

test('no key -> 503 without calling out', async () => {
  await assert.rejects(generateJson({}, {parts: [], schema: {}}, () => assert.fail()), {status: 503})
})

test('upstream errors map to 429/502', async () => {
  await assert.rejects(generateJson({GEMINI_API_KEY: 'k'}, {parts: [], schema: {}}, async () => new Response('slow down', {status: 429})), {status: 429})
  await assert.rejects(generateJson({GEMINI_API_KEY: 'k'}, {parts: [], schema: {}}, async () => new Response('x', {status: 500})), {status: 502})
  await assert.rejects(generateJson({GEMINI_API_KEY: 'k'}, {parts: [], schema: {}}, async () => new Response(JSON.stringify({candidates: [{content: {parts: [{text: 'not json'}]}}]}))), {status: 502})
  await assert.rejects(generateJson({GEMINI_API_KEY: 'k'}, {parts: [], schema: {}}, async () => new Response(JSON.stringify({promptFeedback: {blockReason: 'SAFETY'}}))), /SAFETY/)
})
