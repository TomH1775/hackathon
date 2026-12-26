// Text only ever goes in through textContent or append, never as HTML.
export const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props)
  n.append(...kids.filter((k) => k != null && k !== ''))
  return n
}

export const button = (text, onClick, className = '') => {
  const b = el('button', { type: 'button', className, textContent: text })
  b.addEventListener('click', onClick)
  return b
}

// Shows x^2 and 2^(n+1) as superscripts.
export const rich = (text) => {
  const out = document.createDocumentFragment()
  for (const [i, part] of String(text)
    .split(/\^(\([^()]*\)|-?\d+|[a-z])/i)
    .entries())
    out.append(i % 2 ? el('sup', { textContent: part.replace(/^\((.*)\)$/, '$1') }) : part)
  return out
}
