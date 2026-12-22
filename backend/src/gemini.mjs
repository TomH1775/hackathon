import {HttpError} from './http.mjs'

export const DEFAULT_BASE = 'https://generativelanguage.googleapis.com'

// Calls Gemini generateContent and returns the parsed JSON that matches `schema`.
// parts: Gemini content parts, e.g. {text} or {inline_data: {mime_type, data}} or {file_data: {mime_type, file_uri}}.
// env.GEMINI_API_BASE lets tests and wrangler dev point at a mock server.
export async function generateJson(env, {system, parts, schema, temperature = 0.2}, fetchImpl = fetch) {
  if (!env.GEMINI_API_KEY) throw new HttpError(503, 'GEMINI_API_KEY is not set on the Worker')
  const model = env.GEMINI_MODEL || 'gemini-3.8-flash'
  const url = `${env.GEMINI_API_BASE || DEFAULT_BASE}/v1beta/models/${encodeURIComponent(model)}:generateContent`
  const body = {
    ...(system && {systemInstruction: {parts: [{text: system}]}}),
    contents: [{role: 'user', parts}],
    generationConfig: {temperature, responseMimeType: 'application/json', responseJsonSchema: schema},
  }
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY},
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 500)
    console.error('gemini', res.status, detail)
    throw new HttpError(res.status === 429 ? 429 : 502, `Gemini ${res.status}`)
  }
  const data = await res.json()
  const cand = data.candidates?.[0]
  const text = cand?.content?.parts?.filter(p => !p.thought).map(p => p.text ?? '').join('')
  if (!text) throw new HttpError(502, `Gemini returned no text (${cand?.finishReason ?? data.promptFeedback?.blockReason ?? 'no candidates'})`)
  try {
    return {json: JSON.parse(text), model, usage: data.usageMetadata ?? null}
  } catch {
    throw new HttpError(502, 'Gemini returned invalid JSON')
  }
}
