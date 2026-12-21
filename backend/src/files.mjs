import {unzipSync, strFromU8} from 'fflate'

export const MAX_TEXT_CHARS = 60_000 // per file, after extraction
export const MAX_PDF_BYTES = 20 * 1024 * 1024 // per file, decoded size

const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

// files: [{id, name, mime_type?, data: base64}] as sent by the extension.
// Returns Gemini parts (PDFs inline, Office files as extracted text) and a report per file.
export function filesToParts(files) {
  const parts = [], report = []
  for (const f of files) {
    const base = {id: String(f.id), name: String(f.name ?? f.id)}
    try {
      const kind = detectKind(f)
      if (kind === 'pdf') {
        const bytes = Math.floor(f.data.length * 3 / 4)
        if (bytes > MAX_PDF_BYTES) { report.push({...base, kind, status: 'skipped', reason: 'pdf too large'}); continue }
        parts.push({text: header(base, 'PDF')}, {inline_data: {mime_type: 'application/pdf', data: f.data}})
        report.push({...base, kind, status: 'used'})
      } else if (kind === 'pptx' || kind === 'docx' || kind === 'text') {
        const raw = kind === 'text' ? new TextDecoder().decode(fromBase64(f.data)) : kind === 'pptx' ? pptxText(fromBase64(f.data)) : docxText(fromBase64(f.data))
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

const header = (f, kind) => `=== FILE id=${f.id} (${kind}) name=${JSON.stringify(f.name)} ===`

export function detectKind({mime_type, name, data}) {
  const m = (mime_type || '').toLowerCase().split(';')[0].trim()
  const ext = (String(name || '').match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase()
  if (m === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (m === PPTX || ext === 'pptx') return 'pptx'
  if (m === DOCX || ext === 'docx') return 'docx'
  if (m.startsWith('text/') || ext === 'txt' || ext === 'md') return 'text'
  if (typeof data === 'string' && data.startsWith('JVBERi0')) return 'pdf' // "%PDF-"
  return 'other'
}

export function fromBase64(s) {
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(s)
  const bin = atob(s), out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

// Slide text in slide order, with speaker notes, from a .pptx (zip of XML).
export function pptxText(bytes) {
  const zip = unzipSync(bytes, {filter: f => /^ppt\/(slides|notesSlides)\/(_rels\/)?[^/]+\.xml(\.rels)?$/.test(f.name)})
  const slides = Object.keys(zip).map(n => n.match(/^ppt\/slides\/slide(\d+)\.xml$/)).filter(Boolean)
    .map(m => +m[1]).sort((a, b) => a - b)
  return slides.map(n => {
    const body = paragraphs(strFromU8(zip[`ppt/slides/slide${n}.xml`]), 'a')
    const rels = zip[`ppt/slides/_rels/slide${n}.xml.rels`]
    const notesName = rels && strFromU8(rels).match(/Target="\.\.\/notesSlides\/([^"]+)"/)?.[1]
    // Notes slides repeat the slide number placeholder; drop bare numbers.
    const notes = notesName && zip['ppt/notesSlides/' + notesName] ? paragraphs(strFromU8(zip['ppt/notesSlides/' + notesName]), 'a').filter(l => !/^\d+$/.test(l)) : []
    return `--- slide ${n} ---\n` + body.join('\n') + (notes.length ? '\nNotes: ' + notes.join(' ') : '')
  }).join('\n')
}

export function docxText(bytes) {
  const zip = unzipSync(bytes, {filter: f => f.name === 'word/document.xml'})
  const xml = zip['word/document.xml']
  return xml ? paragraphs(strFromU8(xml), 'w').join('\n') : ''
}

// Joins <ns:t> runs within each <ns:p> paragraph.
function paragraphs(xml, ns) {
  const out = []
  const pRe = new RegExp(`<${ns}:p[ >][\\s\\S]*?</${ns}:p>`, 'g')
  const tRe = new RegExp(`<${ns}:t(?: [^>]*)?>([\\s\\S]*?)</${ns}:t>`, 'g')
  for (const [p] of xml.matchAll(pRe)) {
    const line = [...p.matchAll(tRe)].map(m => decodeXml(m[1])).join('').trim()
    if (line) out.push(line)
  }
  return out
}

const decodeXml = s => s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (_, e) =>
  ({lt: '<', gt: '>', amp: '&', quot: '"', apos: "'"})[e.toLowerCase()] ??
  String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)))
