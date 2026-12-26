import { button, el } from './dom.mjs'
import { recall } from '../lib/recall.mjs'
import { sources, extract, readLink } from '../lib/links.mjs'

async function pdfText(file) {
  if (file.size > 15000000) throw Error('Choose a PDF smaller than 15 MB.')
  const pdf = await import('../lib/pdf.min.mjs')
  pdf.GlobalWorkerOptions.workerSrc = new URL('../lib/pdf.worker.min.mjs', import.meta.url).href
  const task = pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false })
  let text = ''
  try {
    const doc = await task.promise
    for (let n = 1; n <= Math.min(doc.numPages, 20); n++) {
      const page = await doc.getPage(n)
      const { items } = await page.getTextContent()
      text += items.map((i) => i.str + (i.hasEOL ? '\n' : ' ')).join('') + '\n'
    }
    return text
  } finally {
    await task.destroy()
  }
}

async function assignment() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!/^https:\/\/[\w.-]+\.instructure\.com\/courses\/\d+\/assignments\/\d+/.test(tab?.url))
    throw Error('Open a Canvas assignment in this tab, or paste its text below.')
  const [page] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      const body = document.querySelector(
        '#assignment_show .description, .assignment-description, [data-testid="assignment-description"], #assignment_show .user_content, #content .user_content',
      )
      return { name: document.querySelector('h1')?.innerText, body: body?.innerHTML }
    },
  })
  if (!page.result?.body) throw Error('No instructions found. Paste the assignment text below.')
  const school = new URL(tab.url).origin
  const t = document.createElement('template')
  t.innerHTML = page.result.body
  const links = sources(t.content, school)
  return { school, name: page.result.name || 'Canvas assignment', links, text: extract(t.content) }
}

export async function cards(root, home, mode) {
  const back = () => button('‹ Home', home, 'link')
  const status = el('p', { className: 'meta', role: 'status' })
  const notes = el('textarea', {
    rows: 5,
    maxLength: 60000,
    placeholder: 'Mitosis is the division of a cell nucleus.',
  })
  notes.setAttribute('aria-label', 'Study notes')
  const file = el('input', { type: 'file', accept: 'application/pdf' })
  const links = el('div')
  const start = button('Make cards', () => make(notes.value, name), 'primary')
  let name = 'My notes'
  const display = (...kids) => {
    root.replaceChildren(back(), ...kids)
    scrollTo(0, 0)
  }
  const make = async (text, title) => {
    const list = recall(text)
    if (!list.length) {
      status.textContent = 'No usable text. Try a definition or a PDF with selectable text.'
      return
    }
    await save({ name: title, list, i: 0, again: [] })
  }
  async function save(deck) {
    await chrome.storage.local.set({ deck })
    if (!root.hidden && root.contains(active)) draw(deck)
  }
  let active
  function draw(deck) {
    const { list, i, again, name } = deck
    if (i === list.length) {
      display(
        el('h2', {}, 'Round complete'),
        el(
          'p',
          { className: 'score' },
          el('strong', {}, i - again.length + ' of ' + i),
          ' marked as known',
        ),
        again.length
          ? button(
              'Retry ' + again.length + ' missed',
              () => save({ name, list: again, i: 0, again: [] }),
              'primary',
            )
          : el('p', {}, 'You marked every card as known.'),
        button('Go home', home),
      )
    } else {
      const [prompt, answer] = list[i]
      const field = el('textarea', { rows: 2, placeholder: 'Type your answer or say it aloud' })
      field.setAttribute('aria-label', 'Your answer')
      const reveal = button(
        'Reveal answer',
        () => {
          field.readOnly = true
          const next = (retry) => save({ ...deck, i: i + 1, again: retry ? [...again, list[i]] : again })
          reveal.replaceWith(
            el(
              'p',
              { className: 'notice' },
              answer || 'Open response. Check your reasoning against the assignment.',
            ),
            el(
              'div',
              { className: 'row' },
              button('Review again', () => next(true)),
              button('Got it', () => next(false), 'primary'),
            ),
          )
        },
        'primary',
      )
      display(
        el('small', { className: 'eyebrow' }, 'RECALL   /   ' + (i + 1) + ' OF ' + list.length),
        el('h2', {}, name),
        el('progress', { value: i + 1, max: list.length }),
        el('div', { className: 'card' }, el('p', { className: 'prompt' }, prompt), field, reveal),
      )
    }
    active = root.firstChild
  }
  display(
    el('h2', {}, 'Make recall cards'),
    status,
    links,
    notes,
    el('label', {}, 'Or read a PDF', file),
    el('p', { className: 'meta' }, 'Up to 12 cards · first 20 pages · replaces your last deck'),
    start,
  )
  active = root.firstChild
  if (mode === 'resume') {
    const { deck } = await chrome.storage.local.get('deck')
    if (deck && root.contains(active)) draw(deck)
    return
  }
  file.onchange = async () => {
    if (!file.files.length) return
    status.textContent = 'Reading PDF…'
    start.disabled = true
    try {
      notes.value = await pdfText(file.files[0])
      name = file.files[0].name
      status.textContent = notes.value.trim()
        ? 'Review the text before making cards.'
        : 'No text found. Try a PDF with selectable text.'
    } catch (e) {
      status.textContent = 'Could not read this PDF. ' + e.message
    } finally {
      start.disabled = false
    }
  }
  if (mode !== 'assignment') return
  status.textContent = 'Looking for instructions…'
  try {
    const data = await assignment()
    name = data.name
    notes.value = data.text.trim()
    status.textContent = data.links.length
      ? 'Choose a link to replace the text below, or use the assignment instructions.'
      : 'Review the instructions below.'
    for (const { url, label } of data.links) {
      links.append(
        button(
          label + ' · ' + url.hostname,
          async () => {
            try {
              if (
                url.origin !== data.school &&
                !(await chrome.permissions.request({ origins: [url.origin + '/*'] }))
              )
                throw Error()
              status.textContent = 'Reading material…'
              const r = await readLink(url, data.school)
              const text = r.file ? await pdfText(r.file) : r.text
              if (!text.trim()) throw Error()
              notes.value = text.trim()
              name = label
              status.textContent = 'Loaded ' + label + '. Review the text before making cards.'
            } catch {
              status.textContent = 'Could not read this link. Paste the material or choose a PDF.'
            }
          },
          'link',
        ),
      )
    }
  } catch (e) {
    status.textContent = e.message
  }
}
