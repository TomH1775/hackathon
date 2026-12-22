// Fake Gemini for `wrangler dev`: answers coverage calls from fixtures and quiz calls
// from fake-quiz.mjs. Run: npm run mock-gemini (port 8788),
// with GEMINI_API_BASE=http://127.0.0.1:8788 in .dev.vars.
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {answerFor} from './fake-quiz.mjs'

const port = Number(process.argv[2] || 8788)
const bio = JSON.parse(readFileSync(new URL('../test/fixtures/gemini-coverage.json', import.meta.url)))

createServer((req, res) => {
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', () => {
    const body = Buffer.concat(chunks)
    const base = `http://127.0.0.1:${port}`
    if (req.url === '/upload/v1beta/files') { console.log('upload start'); res.writeHead(200, {'x-goog-upload-url': base + '/upload-bytes'}); return res.end('{}') }
    if (req.url === '/upload-bytes') {
      console.log('upload', body.length, 'bytes')
      res.writeHead(200, {'Content-Type': 'application/json'})
      return res.end(JSON.stringify({file: {name: 'files/mock', uri: 'https://generativelanguage.googleapis.com/v1beta/files/mock-' + body.length, state: 'ACTIVE'}}))
    }
    const ok = req.method === 'POST' && /\/v1beta\/models\/[^/]+:generateContent$/.test(req.url) && req.headers['x-goog-api-key']
    console.log(req.method, req.url, `${body.length} bytes`, ok ? 'ok' : 'rejected')
    res.writeHead(ok ? 200 : 400, {'Content-Type': 'application/json'})
    res.end(ok ? JSON.stringify({candidates: [{content: {parts: [{text: JSON.stringify(answerFor(JSON.parse(body), bio))}]}, finishReason: 'STOP'}], usageMetadata: {totalTokenCount: 0}}) : '{"error":"bad request"}')
  })
}).listen(port, '127.0.0.1', () => console.log(`mock Gemini on http://127.0.0.1:${port}`))
