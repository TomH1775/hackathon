# Canvas Radar API (Cloudflare Worker)

Takes a `CourseSnapshot` (`extension/schema/course-snapshot.json`) and a test id, and returns a `Coverage` (`schema/coverage.json`): the topics the test likely covers, ranked, with the file and slide or page each comes from.

## Routes

| Route | Body | Returns |
|---|---|---|
| `GET /health` | | `{ok, version, model, gemini_key}` (`gemini_key` is only whether the secret is set) |
| `POST /coverage/plan` | `{course, test_id}` | `{files: [{id, name, download_url}]}`: which course files to send, best first, at most 12. No Gemini call. |
| `POST /coverage` | `{course, test_id, files: [{id, name, mime_type?, data}]}` | `Coverage`. `data` is base64. |

The Worker can't read Canvas, so the extension downloads the planned files with the student's session and sends them. PDFs go to Gemini as inline PDFs. `.pptx` and `.docx` are unzipped and their text sent (slides in order, with speaker notes). Other types are reported as skipped. File choice: files linked from the test, then files in the test's module and earlier modules back to the previous test. Without module placement it uses files linked from assignments due since the previous test.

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

`limits.cpu_ms` is 30000, which needs the Workers Paid plan. On the free plan (10 ms CPU) remove it: PDF-only requests fit, large `.pptx` unzips may not.

The model is `GEMINI_MODEL` in `wrangler.jsonc`. The request uses `generationConfig.responseMimeType` + `responseJsonSchema`; check one real call after deploying (`/health`, then the side panel).
