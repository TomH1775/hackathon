// Turns Office files into text. Runs in the extension, so the Worker's CPU limit doesn't
// apply, and is reused by backend/src/files.mjs.
import {unzipSync, strFromU8} from './vendor/fflate.mjs'

const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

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

// Joins the text runs within each <ns:p> paragraph. Equations (Office Math, <m:...>) and
// superscript runs are written out as x^(2), (a)/(b), sqrt(x); plain run text would turn
// x squared into "x2".
const MATH = {
  'm:num': ['(', ')'], 'm:den': ['/(', ')'], 'm:sup': ['^(', ')'], 'm:sub': ['_(', ')'], 'm:rad': ['sqrt(', ')'],
}
function paragraphs(xml, ns) {
  const out = []
  const pRe = new RegExp(`<${ns}:p[ >][\\s\\S]*?</${ns}:p>`, 'g')
  const tokRe = new RegExp(`<(?:${ns}|m):t(?: [^>]*)?>([\\s\\S]*?)</(?:${ns}|m):t>|<(/?)(m:(?:num|den|sup|sub|rad))>|<${ns}:r[ >]|<a:rPr[^>]* baseline="([1-9]\\d*)"|<w:vertAlign w:val="superscript"`, 'g')
  for (const [p] of xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '').matchAll(pRe)) {
    let line = '', raised = false
    for (const [tok, t, close, tag, baseline] of p.matchAll(tokRe)) {
      if (t != null) { const s = decodeXml(t); line += raised && s.trim() ? `^(${s.trim()})` : s }
      else if (tag) line += MATH[tag][close ? 1 : 0]
      else raised = !!baseline || tok.startsWith('<w:vertAlign')
    }
    // Empty limits, e.g. the unused parts of a sum.
    line = line.replace(/[\^_]\(\s*\)/g, '').trim()
    if (line) out.push(line)
  }
  return out
}

const decodeXml = s => s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (_, e) =>
  ({lt: '<', gt: '>', amp: '&', quot: '"', apos: "'"})[e.toLowerCase()] ??
  String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)))
