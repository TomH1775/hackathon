// Writes small, fictional fixture files to test/fixtures/. Run: npm run fixtures
import {zipSync, strToU8} from 'fflate'
import {writeFileSync} from 'node:fs'

const dir = new URL('../test/fixtures/', import.meta.url)
const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
const slide = paras => `<?xml version="1.0" encoding="UTF-8"?><p:sld ${A}><p:cSld><p:spTree><p:sp><p:txBody>${paras.map(t => `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`
const notes = paras => `<?xml version="1.0" encoding="UTF-8"?><p:notes ${A}><p:cSld><p:spTree><p:sp><p:txBody>${paras.map(t => `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp></p:spTree></p:cSld></p:notes>`
const rel = target => `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/${target}"/></Relationships>`

writeFileSync(new URL('cell-respiration.pptx', dir), zipSync({
  '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
  'ppt/slides/slide1.xml': strToU8(slide(['Cellular Respiration', 'Glycolysis &amp; the Krebs cycle'])),
  'ppt/slides/slide2.xml': strToU8(slide(['Glycolysis', 'Glucose → 2 pyruvate', 'Net 2 ATP, 2 NADH'])),
  'ppt/slides/slide10.xml': strToU8(slide(['Electron transport chain', 'ATP synthase uses the H+ gradient'])),
  'ppt/slides/_rels/slide2.xml.rels': strToU8(rel('notesSlide1.xml')),
  'ppt/notesSlides/notesSlide1.xml': strToU8(notes(['Stress that glycolysis happens in the cytoplasm.', '2'])),
}))

writeFileSync(new URL('photosynthesis.docx', dir), zipSync({
  'word/document.xml': strToU8('<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Photosynthesis review</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Light reactions </w:t></w:r><w:r><w:t>make ATP and NADPH.</w:t></w:r></w:p></w:body></w:document>'),
}))

// Algebra II, the course the quiz fixtures use. Equations are real Office Math.
const eq = '<a:p><m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><m:sSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup><m:r><m:t> - 5x + 6 = 0</m:t></m:r></m:oMath></a:p>'
writeFileSync(new URL('quadratics.pptx', dir), zipSync({
  'ppt/slides/slide1.xml': strToU8(slide(['4.1 Solving by factoring', 'Set each factor equal to zero'])),
  'ppt/slides/slide2.xml': strToU8(slide(['Example 1']).replace('</p:txBody>', eq + '</p:txBody>')),
  'ppt/slides/slide3.xml': strToU8(slide(['4.2 The discriminant', 'The discriminant is b^2 - 4ac', 'If it is negative there are two complex solutions'])),
}))
writeFileSync(new URL('worksheet-key.docx', dir), zipSync({
  'word/document.xml': strToU8('<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    ['4.2 Worksheet ANSWER KEY', '1. A negative discriminant means two complex solutions.', '2. A discriminant of zero means one real solution.'].map(t => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`).join('') + '</w:body></w:document>'),
}))

// Minimal one-page PDF with a line of text.
writePdf('enzymes.pdf', 'Unit 3: Enzymes and activation energy')
writePdf('worksheet-4-1.pdf', '4.1 Worksheet: solve by factoring. 1. x^2 - 5x + 6 = 0')

function writePdf(name, line) {
  const text = `BT /F1 18 Tf 72 720 Td (${line}) Tj ET`
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let pdf = '%PDF-1.4\n', offs = []
  objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const xref = pdf.length
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  writeFileSync(new URL(name, dir), pdf)
}
console.log('fixtures written')
