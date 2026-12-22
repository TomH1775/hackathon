# Canvas Radar API (Cloudflare Worker)

Takes a `CourseSnapshot` (`extension/schema/course-snapshot.json`) and a test id, and returns a `Coverage` (`schema/coverage.json`): the topics the test likely covers, ranked, with the file and slide or page each comes from.

## Routes

| Route | Body | Returns |
|---|---|---|
| `GET /health` | | `{ok, version, model, gemini_key}` (`gemini_key` is only whether the secret is set) |
| `POST /files` | one PDF, `Content-Type: application/pdf` | `{uri}`. Streams the PDF to Gemini's Files API, which deletes it after 48 hours. |
| `POST /coverage/plan` | `{course, test_id, topics?}` | `{files: [{id, name, download_url}]}`: which course files to send, best first, at most 12. With `topics`, the files those topics cite plus the teacher's answer keys. No Gemini call. |
| `POST /coverage` | `{course, test_id, files}` | `Coverage` |
| `POST /diagnostic` | `{course, test_id, topics, files, avoid?}` | `Diagnostic` (`schema/quiz.json`): 5 to 8 checked questions across the topics |
| `POST /practice` | `{course, test_id, topics, files, avoid?}` | `PracticeSet` (`schema/quiz.json`): 3 to 5 checked problems per topic, each with a worked solution |

`topics` are the `topics` of a `Coverage`. `avoid` lists question prompts not to repeat. Each entry of `files` is `{id, name}` plus one of `uri` (from `POST /files`), `kind` and `text` (Office files the extension has read), or base64 `data`.

The Worker can't read Canvas, so the extension downloads the planned files with the student's session, turns `.pptx` and `.docx` into text (`extension/lib/office.mjs`, equations included) and sends PDFs through `POST /files`. Other types are reported as skipped. Pictures inside slides are not read. File choice: files linked from the test, then files in the test's module and earlier modules back to the previous test. Without module placement it uses files linked from assignments due since the previous test.

## How answers are checked

1. One Gemini call writes questions from the topic files.
2. A second call gets the questions without the answers and solves them. If it disagrees, or says a question is unclear, the question is dropped. Its steps are the worked solution.
3. The answer must then pass one of these, recorded in `check.method`:
   - `math`: the solver restates the question as an expression or equation, and `src/mathcheck.mjs` computes it with mathjs. For multiple choice, no other choice may fit.
   - `answer_key`: the solver quotes a file whose name marks it as an answer key. For Office files the quote must really be in the text. PDF quotes are the model's reading of the page (`quote_confirmed: false`).
   - `course_file`: the same, from slides or notes. This is weaker, so these are only used when a topic has nothing better or the set would be too short, and the student is told.

Rejected questions are listed by reason in `dropped`. If too few pass, it tries once more and then returns what it has with `short: true`.

## Run locally (no key needed)

```sh
cd backend
npm ci
npm test                     # unit + fixture tests, Gemini mocked
cp .dev.vars.example .dev.vars
npm run mock-gemini &        # fake Gemini on :8788
npx wrangler dev             # Worker on :8787
node scripts/smoke.mjs       # posts the fixture course and files
```

`npm run fixtures` rebuilds the fictional fixture files in `test/fixtures/`.

## Deploy (you do this; never commit the key)

```sh
cd backend
npx wrangler login
npx wrangler secret put GEMINI_API_KEY   # paste the paid key when prompted
npx wrangler deploy
```

Then set `API_BASE` in `extension/config.js` to the printed `https://….workers.dev` URL and reload the extension. Once you know the extension's id, set `ALLOWED_ORIGINS` in `wrangler.jsonc` to `chrome-extension://<id>` so other extensions can't use it. The Origin check only stops browsers; anyone with curl can still call the URL and spend the key, so add a Cloudflare rate-limiting rule before sharing it.

This runs on the Workers Free plan, which allows 10 ms of CPU per request (waiting on Gemini doesn't count). That is why PDFs are streamed instead of sent as base64: base64 took about 6 ms per MB. Don't add `limits.cpu_ms` to `wrangler.jsonc`; the free plan rejects the deploy.

The model is `GEMINI_MODEL` in `wrangler.jsonc`. The request uses `generationConfig.responseMimeType` + `responseJsonSchema`.
