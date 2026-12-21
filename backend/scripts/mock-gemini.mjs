// Fake Gemini for `wrangler dev`: answers every generateContent call with
// test/fixtures/gemini-coverage.json. Run: npm run mock-gemini (port 8788),
// with GEMINI_API_BASE=http://127.0.0.1:8788 in .dev.vars.
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'

const port = Number(process.argv[2] || 8788)
const answer = readFileSync(new URL('../test/fixtures/gemini-coverage.json', import.meta.url), 'utf8')

createServer((req, res) => {
  let size = 0
  req.on('data', c => { size += c.length })
  req.on('end', () => {
    const ok = req.method === 'POST' && /\/v1beta\/models\/[^/]+:generateContent$/.test(req.url) && req.headers['x-goog-api-key']
    console.log(req.method, req.url, `${size} bytes`, ok ? 'ok' : 'rejected')
    res.writeHead(ok ? 200 : 400, {'Content-Type': 'application/json'})
    res.end(ok ? JSON.stringify({candidates: [{content: {parts: [{text: answer}]}, finishReason: 'STOP'}], usageMetadata: {totalTokenCount: 0}}) : '{"error":"bad request"}')
  })
}).listen(port, '127.0.0.1', () => console.log(`mock Gemini on http://127.0.0.1:${port}`))
