import { detectKind, docxText, pptxText } from '../lib/office.mjs'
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

async function localText(file) {
  if (file.size > 15000000) throw Error('Choose a file smaller than 15 MB.')
  const kind = detectKind({ name: file.name, mime_type: file.type })
  if (kind === 'pdf') return pdfText(file)
  if (kind === 'text') return file.text()
  if (kind === 'pptx' || kind === 'docx') {
    const bytes = new Uint8Array(await file.arrayBuffer())
    return kind === 'pptx'
      ? pptxText(bytes)
          .replace(/^--- slide \d+ ---\s*$/gm, '')
          .replace(/^Notes:\s*/gm, '')
      : docxText(bytes)
  }
  throw Error('Use a PDF, DOCX, PPTX, TXT or Markdown file.')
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

export async function cards(root, home, mode, create) {
  const back = () => button('‹ Back', home, 'link')
  const status = el('p', { className: 'meta', role: 'status' })
  const notes = el('textarea', {
    rows: 5,
    maxLength: 60000,
    placeholder: 'Paste your notes, or use one question :: answer per line.',
  })
  notes.setAttribute('aria-label', 'Study notes')
  const file = el('input', { type: 'file', accept: '.pdf,.docx,.pptx,.txt,.md' })
  const links = el('div')
  const title = el('input', { type: 'text', maxLength: 90, placeholder: 'Deck name', value: 'My notes' })
  title.setAttribute('aria-label', 'Deck name')
  const saveRound = async (kind) => {
    const pairs = recall(notes.value)
    if (!pairs.length) {
      status.textContent = 'No usable text. Try a definition or a text PDF.'
      return
    }
    actions.disabled = true
    try {
      await create(title.value, pairs, kind)
      if (mode === 'notes') await chrome.storage.local.set({ notesDraft: null })
    } catch {
      status.textContent = 'Could not save cards. Check extension storage.'
      actions.disabled = false
    }
  }
  const start = button('Make cards', () => saveRound('recall'), 'primary')
  const quiz = button('Quiz me', () => saveRound('quiz'))
  const actions = el('fieldset', { className: 'row' }, start, quiz)
  const preview = el('details')
  const refresh = () => {
    const list = recall(notes.value)
    quiz.hidden = new Set(list.map((x) => x[1]).filter(Boolean)).size < 2
    preview.hidden = !notes.value.trim()
    preview.replaceChildren(
      el('summary', {}, list.length + (list.length === 1 ? ' card' : ' cards') + ' · Preview'),
      ...list.map(([q, a]) =>
        el('div', { className: 'history' }, q, el('strong', {}, a || 'Open response')),
      ),
    )
  }
  const draft = el('small', { className: 'meta' })
  const persist = async () => {
    if (mode !== 'notes') return
    const notesDraft = notes.value ? { name: title.value, value: notes.value.slice(0, 60000) } : null
    try {
      await chrome.storage.local.set({ notesDraft })
      draft.textContent = notesDraft ? 'Draft saved on this device.' : ''
    } catch {
      draft.textContent = 'Draft could not be saved.'
    }
  }
  notes.oninput = () => {
    refresh()
    persist()
  }
  title.oninput = persist
  refresh()
  root.replaceChildren(
    back(),
    el('h2', {}, 'Make recall cards'),
    status,
    links,
    title,
    notes,
    draft,
    preview,
    el('label', {}, 'PDF, Word, PowerPoint or text', file),
    el('p', { className: 'meta' }, '12 cards max · first 20 PDF pages · saved in Library'),
    actions,
  )
  if (mode === 'notes') {
    const { notesDraft } = await chrome.storage.local.get('notesDraft')
    if (notesDraft && !notes.value) {
      title.value = notesDraft.name
      notes.value = notesDraft.value
      draft.textContent = 'Restored your saved draft.'
      refresh()
    }
  }
  file.onchange = async () => {
    if (!file.files.length) return
    status.textContent = 'Reading file…'
    actions.disabled = true
    try {
      notes.value = await localText(file.files[0])
      title.value = file.files[0].name.slice(0, 90)
      refresh()
      if (root.contains(file)) await persist()
      status.textContent = notes.value.trim()
        ? 'Review the text before making cards.'
        : 'No text found. Try a document with selectable text.'
    } catch (e) {
      status.textContent = 'Could not read this file. ' + e.message
    } finally {
      actions.disabled = false
    }
  }
  if (mode !== 'assignment') return
  status.textContent = 'Looking for instructions…'
  try {
    const data = await assignment()
    title.value = data.name
    notes.value = data.text.trim()
    refresh()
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
              title.value = label
              refresh()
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
