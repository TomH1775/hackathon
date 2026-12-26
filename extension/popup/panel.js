import { STORAGE_KEY } from '../fetcher/snapshot.mjs'
import { upcomingTests, lastTest, coverageKey } from '../fetcher/coverage.mjs'
import { quizKey } from '../lib/quiz.mjs'
import { el, button } from './dom.mjs'
import { openQuiz, quizSummary } from './quiz.mjs'
import { demo } from './demo.mjs'
import { cards } from './cards.mjs'

const $ = (s) => document.querySelector(s)
const busy = (x) => x?.state === 'loading' && Date.now() - Date.parse(x.at) < 150000
let onCanvas = false
function showQuiz() {
  $('#home').hidden = true
  $('#quiz').hidden = false
  $('#help').hidden = true
  scrollTo(0, 0)
  return $('#quiz')
}
function home() {
  $('#quiz').replaceChildren()
  $('#quiz').hidden = true
  $('#help').hidden = $('#home').hidden = false
  $('#study').setAttribute('aria-pressed', !onCanvas)
  $('#canvas').setAttribute('aria-pressed', onCanvas)
  $('#courses').hidden = !onCanvas
  $('#start').hidden = onCanvas
  scrollTo(0, 0)
  render()
}
$('#study').onclick = () => {
  onCanvas = false
  home()
}
$('#canvas').onclick = () => {
  onCanvas = true
  home()
}
$('#help').onclick = () =>
  showQuiz().replaceChildren(
    button('‹ Home', home, 'link'),
    el('h2', {}, 'How Sprig works'),
    el('h3', {}, 'Try it offline'),
    el(
      'p',
      {},
      'Start the algebra demo. Answer or skip each question, then practice just the topics you missed. Sprig saves each step on this device.',
    ),
    el('h3', {}, 'Build your own cards'),
    el(
      'p',
      {},
      'Open a Canvas assignment or paste notes. Sprig hides terms and definitions locally. Reveal each answer and mark what needs another try.',
    ),
    el('h3', {}, 'Study for a test'),
    el(
      'p',
      {},
      'On a signed-in Instructure Canvas tab, choose Canvas tests and sync. AI questions require the local server and a Gemini key. Use notes if the server is offline.',
    ),
    button(
      'Clear saved data',
      (e) => {
        const b = e.currentTarget
        b.textContent = 'Confirm clear all Sprig progress'
        b.onclick = async () => {
          await chrome.storage.local.clear()
          home()
        }
      },
      'link',
    ),
  )
$('#demo').onclick = () => openQuiz(showQuiz(), { ...demo, close: home })
for (const mode of ['notes', 'assignment', 'resume'])
  $('#' + mode).onclick = () => cards(showQuiz(), home, mode)
$('#refresh').onclick = async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    const r = await chrome.runtime.sendMessage({ type: 'refresh', tabId: tab?.id })
    if (!r?.ok) throw Error(r?.error || 'Sync failed.')
  } catch (e) {
    $('#status').textContent = e.message
  }
}
async function render() {
  const all = await chrome.storage.local.get(null)
  const { [STORAGE_KEY]: snap, status, deck } = all
  const d = all[quizKey(demo.course.id, demo.test.id)]
  const summary = quizSummary(d)
  $('#demo').textContent =
    (d?.finished_at
      ? 'Results and practice'
      : d?.diagnostic?.state === 'ok'
        ? 'Resume quiz'
        : 'Try the quiz') + ' →'
  $('#detail').textContent = summary.note || '3 questions · about 2 min'
  $('#resume').hidden = !deck
  if (deck) $('#resume small').textContent = deck.name + ' · ' + deck.i + ' of ' + deck.list.length
  $('#refresh').disabled = busy(status)
  $('#status').textContent = busy(status)
    ? 'Reading Canvas…'
    : status?.state === 'error'
      ? status.message
      : snap
        ? snap.courses.length +
          (snap.courses.length === 1 ? ' course' : ' courses') +
          ' · synced ' +
          new Date(snap.fetched_at).toLocaleString()
        : 'Open a signed-in Canvas tab, then sync to find tests.'
  const box = $('#tests')
  box.replaceChildren()
  if (!snap) return
  const courses = snap.courses
    .map((c) => {
      const next = upcomingTests(c)
      const past = next.length ? null : lastTest(c)
      return { c, list: past ? [past] : next, past }
    })
    .sort(
      (a, b) =>
        (a.past || !a.list.length ? Infinity : Date.parse(a.list[0].due_at)) -
        (b.past || !b.list.length ? Infinity : Date.parse(b.list[0].due_at)),
    )
  for (const { c, list, past } of courses) {
    if (!list.length) continue
    box.append(
      el(
        'section',
        {},
        el('h2', {}, c.name),
        ...list.map((t) =>
          testBlock(c, t, all[coverageKey(c.id, t.id)], all[quizKey(c.id, t.id)], !!past),
        ),
      ),
    )
  }
  if (!box.children.length)
    box.append('No dated tests found. You can still make cards from your assignment.')
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && !$('#home').hidden) render()
})
home()
// One upcoming test: a button to ask what it covers, then the topics.
function testBlock(course, t, cov, quiz, isPast) {
  const due = new Date(t.due_at).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
  const btn = el('button', {
    type: 'button',
    className: 'small',
    textContent: cov?.state === 'ok' ? 'Redo' : 'What\u2019s on it?',
    disabled: busy(cov),
  })
  btn.addEventListener('click', async () => {
    btn.disabled = true
    const res = await chrome.runtime.sendMessage({ type: 'coverage', courseId: course.id, testId: t.id })
    if (!res?.ok) {
      btn.disabled = false
      $('#status').textContent = res?.error || 'Try again.'
    }
  })
  const body = []
  if (busy(cov)) body.push(el('p', { className: 'meta', textContent: 'Reading course files\u2026' }))
  if (cov?.state === 'error') body.push(el('p', { className: 'err', textContent: cov.message }))
  if (cov?.state === 'ok') {
    const r = cov.result
    const used = r.files.filter((f) => f.status === 'used').length
    body.push(
      el('div', {
        className: 'meta',
        textContent:
          (r.test.grade_share_pct != null ? `${r.test.grade_share_pct}% of grade · ` : '') +
          (r.based_on === 'files'
            ? `from ${used} file${used === 1 ? '' : 's'}`
            : 'from titles only, no files read'),
      }),
    )
    body.push(
      el(
        'ol',
        { className: 'topics' },
        ...r.topics.map((tp) =>
          el(
            'li',
            { className: 'imp-' + tp.importance },
            el('strong', { textContent: tp.name }),
            ' ',
            el('span', { className: 'tag', textContent: tp.importance }),
            el('div', { textContent: tp.summary }),
            tp.sources.length
              ? el('div', {
                  className: 'meta',
                  textContent: tp.sources
                    .map((s) => s.file_name + (s.where ? ` (${s.where})` : ''))
                    .join(' · '),
                })
              : '',
          ),
        ),
      ),
    )
    if (r.topics.length) {
      const s = quizSummary(quiz)
      const open = el('button', { type: 'button', className: 'primary', textContent: s.label })
      open.addEventListener('click', () => {
        showQuiz()
        openQuiz($('#quiz'), {
          course,
          test: t,
          coverage: r,
          close: () => {
            home()
          },
        })
      })
      body.unshift(
        el(
          'div',
          { className: 'row' },
          open,
          s.note ? el('span', { className: 'meta', textContent: s.note }) : '',
        ),
      )
    }
    if (r.notes) body.push(el('p', { className: 'meta', textContent: r.notes }))
  }
  return el(
    'div',
    { className: 'test' },
    el(
      'div',
      { className: 'test-head' },
      el('span', { textContent: `${t.name} \u00b7 ${isPast ? 'was ' : ''}${due}` }),
      btn,
    ),
    ...body,
  )
}
