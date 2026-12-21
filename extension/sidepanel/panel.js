import {STORAGE_KEY} from '../fetcher/snapshot.mjs'

const $ = s => document.querySelector(s)
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n }

async function render() {
  const {[STORAGE_KEY]: snap, status} = await chrome.storage.local.get([STORAGE_KEY, 'status'])
  const when = t => new Date(t).toLocaleString()
  $('#refresh').disabled = status?.state === 'loading'
  $('#status').className = status?.state === 'error' ? 'err' : ''
  $('#status').textContent =
    status?.state === 'loading' ? 'Reading Canvas…' :
    status?.state === 'error' ? status.message :
    snap ? `${snap.courses.length} courses · updated ${when(snap.fetched_at)}` : 'No data yet. Press Refresh.'
  const box = $('#courses')
  box.replaceChildren()
  for (const c of snap?.courses ?? []) {
    const n = c.assignment_groups.reduce((s, g) => s + g.assignments.length, 0)
    const files = el('ul', {}, ...c.files.slice(0, 8).map(f => el('li', {}, el('a', {href: f.download_url, target: '_blank', rel: 'noopener', textContent: f.name}))))
    box.append(el('section', {},
      el('h2', {textContent: c.name}),
      el('div', {className: 'meta', textContent: `${c.assignment_groups.length} groups · ${n} assignments · ${c.modules.length} modules · ${c.files.length} files` + (c.errors.length ? ' · missing ' + c.errors.join(', ') : '')}),
      files))
  }
}

$('#refresh').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true})
  const res = await chrome.runtime.sendMessage({type: 'refresh', tabId: tab?.id})
  if (!res?.ok) { $('#status').className = 'err'; $('#status').textContent = res?.error ?? 'Refresh failed' }
})
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local') render() })
render().then(async () => {
  const {[STORAGE_KEY]: snap} = await chrome.storage.local.get(STORAGE_KEY)
  if (!snap) $('#refresh').click()
})
