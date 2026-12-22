import {pptxText, docxText, detectKind} from '../../extension/lib/office.mjs'

export {pptxText, docxText, detectKind}

export const MAX_TEXT_CHARS = 60_000 // per file, after extraction
export const MAX_PDF_BYTES = 20 * 1024 * 1024 // per file, decoded size

// files: [{id, name, mime_type?, data: base64}] or, for Office files the extension has
// already unzipped, [{id, name, kind, text}]. Text costs the Worker almost no CPU.
// Returns Gemini parts (PDFs inline, Office files as extracted text) and a report per file.
export function filesToParts(files) {
  const parts = [], report = []
  for (const f of files) {
    const base = {id: String(f.id), name: String(f.name ?? f.id)}
    try {
      const kind = typeof f.text === 'string' ? (TEXT_KINDS.includes(f.kind) ? f.kind : 'text') : detectKind(f)
      if (kind === 'pdf') {
        const bytes = Math.floor(f.data.length * 3 / 4)
        if (bytes > MAX_PDF_BYTES) { report.push({...base, kind, status: 'skipped', reason: 'pdf too large'}); continue }
        parts.push({text: header(base, 'PDF')}, {inline_data: {mime_type: 'application/pdf', data: f.data}})
        report.push({...base, kind, status: 'used'})
      } else if (kind === 'pptx' || kind === 'docx' || kind === 'text') {
        const raw = typeof f.text === 'string' ? f.text : kind === 'text' ? new TextDecoder().decode(fromBase64(f.data)) : kind === 'pptx' ? pptxText(fromBase64(f.data)) : docxText(fromBase64(f.data))
        const text = raw.trim()
        if (!text) { report.push({...base, kind, status: 'skipped', reason: 'no text found'}); continue }
        const truncated = text.length > MAX_TEXT_CHARS
        parts.push({text: header(base, kind.toUpperCase()) + '\n' + text.slice(0, MAX_TEXT_CHARS) + (truncated ? '\n[truncated]' : '')})
        report.push({...base, kind, status: 'used', ...(truncated && {reason: 'text truncated'})})
      } else {
        report.push({...base, kind: 'other', status: 'skipped', reason: 'unsupported type'})
      }
    } catch (e) {
      report.push({...base, kind: 'other', status: 'skipped', reason: 'could not read file'})
    }
  }
  return {parts, report}
}

const TEXT_KINDS = ['pptx', 'docx', 'text']
const header = (f, kind) => `=== FILE id=${f.id} (${kind}) name=${JSON.stringify(f.name)} ===`

export function fromBase64(s) {
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(s)
  const bin = atob(s), out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
