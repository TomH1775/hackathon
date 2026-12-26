import { STORAGE_KEY } from '../fetcher/snapshot.mjs'
import { upcomingTests, lastTest, coverageKey } from '../fetcher/coverage.mjs'
import { quizKey } from '../lib/quiz.mjs'
import { el, button } from './dom.mjs'
import { openQuiz, quizSummary } from './quiz.mjs'
import { demo } from './demo.mjs'
import { cards } from './cards.mjs'
import { init, createLibrary } from './library.mjs'
import { activity, due, day, deadlines } from '../lib/study.mjs'
import { progress, planner, focusClock } from './planner.mjs'

const $ = (s) => document.querySelector(s)
const busy = (x) => x?.state === 'loading' && Date.now() - Date.parse(x.at) < 150000
let tab = 'study'
const tabs = { study: 'start', canvas: 'courses', progress: 'stats', library: 'decks' }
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
  for (const [name, screen] of Object.entries(tabs)) {
    $('#' + name).setAttribute('aria-pressed', name === tab)
    $('#' + screen).hidden = name !== tab
  }
  scrollTo(0, 0)
  return render()
}
const library = createLibrary($('#quiz'), showQuiz, home, () =>
  cards(showQuiz(), home, 'notes', library.create),
)
for (const name of Object.keys(tabs))
  $('#' + name).onclick = () => {
    tab = name
    home()
  }
$('#goal').onclick = () => $('#progress').click()
$('#urgent').onclick = async () => {
  tab = 'canvas'
  await home()
  const plan = $('#plan details')
  if (plan) plan.open = true
}
$('#help').onclick = () =>
  showQuiz().replaceChildren(
    button('‹ Back', home, 'link'),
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
    el('h3', {}, 'Review on schedule'),
    el(
      'p',
      {},
      'Library saves each deck. Got it schedules the next review in 1, 3, 7, 14, 30 or 60 days. Misses stay due. Quiz me mixes answers from your cards. A new session replaces the current round, keeping card ratings.',
    ),
    el('h3', {}, 'Plan your day'),
    el(
      'p',
      {},
      'Set an answer goal in Progress. Start a focus timer to see the remaining time whenever you open Sprig. There is no background alarm.',
    ),
    el('h3', {}, 'Study for a test'),
    el(
      'p',
      {},
      'On a signed-in Instructure Canvas tab, choose Canvas and sync. AI questions require the local server and a Gemini key. Use notes if the server is offline.',
    ),
    button(
      'Clear saved data',
      async (e) => {
        const b = e.currentTarget
        if (!b.dataset.armed) {
          b.dataset.armed = 'yes'
          b.textContent = 'Confirm clear all Sprig progress'
          return
        }
        await chrome.storage.local.clear()
        location.reload()
      },
      'link',
    ),
  )
$('#demo').onclick = () => openQuiz(showQuiz(), { ...demo, close: home })
for (const mode of ['notes', 'assignment'])
  $('#' + mode).onclick = () => cards(showQuiz(), home, mode, library.create)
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
  const { [STORAGE_KEY]: snap, status, library: lib } = all
  if (!lib) return
  if (tab === 'library') return library.manage($('#decks'), lib)
  if (tab === 'progress') return progress($('#stats'), all)
  if (tab === 'study') {
    $('#notes small').textContent = all.notesDraft
      ? 'Continue draft · ' + (all.notesDraft.name || 'My notes')
      : 'PDF, Word, PowerPoint or text'
    const d = all[quizKey(demo.course.id, demo.test.id)]
    const summary = quizSummary(d)
    const ready = due(lib)
    const s = lib.session
    const continuing = s && s.i < s.pairs.length
    const demoLabel = d?.finished_at
      ? 'Results and practice'
      : d?.diagnostic?.state === 'ok'
        ? 'Resume quiz'
        : 'Try the quiz'
    const hero = (caption, title, detail, label, fn) => {
      $('#caption').textContent = caption
      $('#headline').textContent = title
      $('#detail').textContent = detail
      $('#go').textContent = label + ' →'
      $('#go').onclick = fn
    }
    $('#demo').hidden = false
    $('#demo').textContent = 'Algebra demo · ' + demoLabel + ' →'
    if (continuing) {
      const name = lib.decks.find((x) => x.id === s.pairs[s.i][0])?.name
      hero('CONTINUE', name, s.i + ' of ' + s.pairs.length + ' complete', 'Resume round', library.resume)
    } else if (ready.length) {
      hero(
        'DAILY REVIEW',
        ready.length + ' card' + (ready.length === 1 ? '' : 's') + ' due',
        'About ' +
          Math.ceil(Math.min(ready.length, 10) / 3) +
          ' min · ' +
          Math.min(10, ready.length) +
          ' this round',
        'Start review',
        () => library.start(ready.slice(0, 10)),
      )
    } else if (lib.decks.some((d) => !d.archived)) {
      const next = lib.decks
        .filter((d) => !d.archived)
        .flatMap((d) => d.cards.map((c) => c.due))
        .sort()[0]
      hero(
        'DAILY REVIEW',
        'All caught up',
        'Next review ' +
          new Date(next + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        'Browse decks',
        () => $('#library').click(),
      )
    } else {
      $('#demo').hidden = true
      hero(
        'OFFLINE DEMO',
        'Algebra warm-up',
        summary.note || '3 questions · about 2 min',
        demoLabel,
        () => openQuiz(showQuiz(), { ...demo, close: home }),
      )
    }
    const { today, streak } = activity(all)
    $('#goal span').textContent =
      today >= lib.goal ? 'Goal met · ' + today + ' today' : today + ' / ' + lib.goal + ' answers'
    $('#goal progress').max = lib.goal
    $('#goal progress').value = today
    $('#goal strong').textContent = streak ? streak + 'd streak' : 'Set goal ›'
    const pending = deadlines(snap).filter((x) => x.late || day(x.a.due_at) < day(new Date(), 7))
    const missing = pending.filter((x) => x.late).length
    $('#urgent').hidden = !pending.length
    if (pending.length) {
      const next = pending[0].a
      const when = missing
        ? missing + ' missing'
        : day(next.due_at) === day()
          ? 'Due today'
          : day(next.due_at) === day(new Date(), 1)
            ? 'Tomorrow'
            : new Date(next.due_at).toLocaleDateString(undefined, {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              })
      $('#urgent').textContent =
        (pending.length >= 10 ? 'Busy week · ' + pending.length + ' items' : when + ' · ' + next.name) +
        '  ›'
      $('#urgent').title = next.name
    }
    return
  }
  planner($('#plan'), snap)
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
  if (
    area === 'local' &&
    !$('#home').hidden &&
    Object.keys(changes).some((k) => k !== 'clock' && k !== 'library') &&
    tab !== 'library'
  )
    render()
})
await init()
await focusClock($('#focus'), $('#clock'))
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
