import {STORAGE_KEY} from '../fetcher/snapshot.mjs'
import {upcomingTests, coverageKey} from '../fetcher/coverage.mjs'

const $ = s => document.querySelector(s)
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n }

async function render() {
  const all = await chrome.storage.local.get(null)
  const {[STORAGE_KEY]: snap, status} = all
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
    const tests = upcomingTests(c).map(t => testBlock(c, t, all[coverageKey(c.id, t.id)]))
    box.append(el('section', {},
      el('h2', {textContent: c.name}),
      el('div', {className: 'meta', textContent: `${c.assignment_groups.length} groups · ${n} assignments · ${c.modules.length} modules · ${c.files.length} files` + (c.errors.length ? ' · missing ' + c.errors.join(', ') : '')}),
      ...tests,
      files))
  }
}

// One upcoming test: a button to ask what it covers, then the topics.
function testBlock(course, t, cov) {
  const due = new Date(t.due_at).toLocaleDateString(undefined, {weekday: 'short', month: 'short', day: 'numeric'})
  const btn = el('button', {type: 'button', className: 'small', textContent: cov?.state === 'ok' ? 'Redo' : 'What\u2019s on it?', disabled: cov?.state === 'loading'})
  btn.addEventListener('click', async () => {
    btn.disabled = true
    const res = await chrome.runtime.sendMessage({type: 'coverage', courseId: course.id, testId: t.id})
    if (!res?.ok) btn.disabled = false
  })
  const body = []
  if (cov?.state === 'loading') body.push(el('p', {className: 'meta', textContent: 'Reading course files\u2026'}))
  if (cov?.state === 'error') body.push(el('p', {className: 'err', textContent: cov.message}))
  if (cov?.state === 'ok') {
    const r = cov.result
    const used = r.files.filter(f => f.status === 'used').length
    body.push(el('div', {className: 'meta', textContent: (r.test.grade_share_pct != null ? `${r.test.grade_share_pct}% of grade · ` : '') +
      (r.based_on === 'files' ? `from ${used} file${used === 1 ? '' : 's'}` : 'from titles only, no files read')}))
    body.push(el('ol', {className: 'topics'}, ...r.topics.map(tp => el('li', {className: 'imp-' + tp.importance},
      el('strong', {textContent: tp.name}), ' ', el('span', {className: 'tag', textContent: tp.importance}),
      el('div', {textContent: tp.summary}),
      tp.sources.length ? el('div', {className: 'meta', textContent: tp.sources.map(s => s.file_name + (s.where ? ` (${s.where})` : '')).join(' · ')}) : ''))))
    if (r.notes) body.push(el('p', {className: 'meta', textContent: r.notes}))
  }
  return el('div', {className: 'test'}, el('div', {className: 'test-head'}, el('span', {textContent: `${t.name} \u00b7 ${due}`}), btn), ...body)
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
