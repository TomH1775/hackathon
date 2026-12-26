import { saveMistakes } from './library.mjs'
import { mistakes } from '../lib/study.mjs'
import { demoServer } from './demo.mjs'
import { el, button, rich } from './dom.mjs'
import { read, update } from './store.mjs'
import { radarApi } from '../fetcher/api.mjs'
import { API_BASE } from '../config.js'
import { quizKey, isRight, readNumber, scoreDiagnostic, checkLabel, SKIPPED } from '../lib/quiz.mjs'

// Requests run here rather than in the service worker: Chrome stops a service worker
// whose fetch takes over 30 seconds, and writing plus checking questions can.
const liveServer = radarApi({ api: API_BASE })
const running = new Set()
// The open test, so a request that finishes after the student left and came back still
// updates the right screen.
let open = null
const queued = new Set()
const explain = (e) =>
  e instanceof TypeError ? 'Start the Sprig server or try the offline demo.' : String(e.message || e)

// Opens the check for one test inside `root`. close() returns to the course list.
export function openQuiz(root, { course, test, coverage, close }) {
  const server = course.demo ? demoServer : liveServer
  const key = quizKey(course.id, test.id)
  const view = { key, show, refreshTopic }
  open = view
  const leave = () => {
    open = null
    close()
  }
  const current = () => (open?.key === key ? open : null)
  const topicsByName = new Map(coverage.topics.map((t) => [t.name, t]))

  async function show(focus = true) {
    const rec = await read(key)
    if (open !== view) return
    root.replaceChildren(
      el('nav', {}, button('‹ Home', leave, 'link')),
      el('h2', { className: 'title', tabIndex: -1, textContent: test.name }),
      ...screen(rec),
    )
    if (focus) {
      root.querySelector('h2').focus({ preventScroll: true })
      scrollTo(0, 0)
    }
  }

  function screen(rec) {
    const d = rec.diagnostic
    if (d?.state === 'loading' && running.has(key))
      return [
        waiting(
          'Writing questions from your class files and checking every answer. This can take a minute or two.',
        ),
      ]
    if (d?.state === 'ok') return rec.finished_at ? results(rec) : question(rec)
    return [
      course.demo ? el('p', { className: 'meta', textContent: 'Offline demo · 3 questions' }) : null,
      d
        ? el('p', {
            className: 'err',
            role: 'alert',
            textContent: d.message ?? 'That got interrupted before it finished.',
          })
        : null,
      el('p', {
        textContent: course.demo
          ? 'Try three algebra questions. Get a score and extra practice on any topic you miss.'
          : 'Keep this popup open while Sprig creates questions from your materials using Gemini.',
      }),
      button(d ? 'Try again' : 'Start the check', () => start(), 'primary'),
    ].filter(Boolean)
  }

  async function start() {
    if (running.has(key) || queued.has(key)) return
    running.add(key)
    const old = await update(key, (r) => {
      r.diagnostic = {
        state: 'loading',
        seen: r.diagnostic?.seen ?? r.diagnostic?.result?.questions.map((q) => q.prompt) ?? [],
      }
    })
    current()?.show()
    let diagnostic
    try {
      const result = await server.diagnostic(course, test.id, coverage.topics, old.diagnostic.seen)
      diagnostic = result.questions.length
        ? { state: 'ok', result }
        : { state: 'error', message: 'No question passed the answer checks. Try again.' }
    } catch (e) {
      diagnostic = { state: 'error', message: explain(e) }
    }
    running.delete(key)
    await update(key, (r) =>
      Object.assign(
        r,
        diagnostic.state === 'ok'
          ? { diagnostic, answers: {}, position: 0, finished_at: null, practice: {} }
          : { diagnostic: { ...diagnostic, seen: old.diagnostic.seen } },
      ),
    )
    current()?.show()
  }

  // --- Diagnostic: one question at a time, nothing marked until the end.
  function question(rec) {
    const qs = rec.diagnostic.result.questions,
      i = Math.min(rec.position ?? 0, qs.length - 1),
      q = qs[i]
    const last = i === qs.length - 1
    const input = answerInput(q, rec.answers[q.id])
    const go = async (answer, to) => {
      await update(key, (r) => {
        if (answer !== undefined) r.answers[q.id] = answer
        if (to < qs.length) {
          r.position = to
          return
        }
        const s = scoreDiagnostic(qs, r.answers)
        r.finished_at = new Date().toISOString()
        r.history = [
          ...(r.history ?? []),
          { title: test.name, at: r.finished_at, correct: s.correct, total: s.total, missed: s.missed },
        ]
      })
      show()
    }
    const form = el(
      'form',
      { className: 'card' },
      input.node,
      el(
        'div',
        { className: 'row' },
        el('button', { type: 'submit', className: 'primary', textContent: last ? 'Finish' : 'Next' }),
        button('I don’t know', () => go(SKIPPED, i + 1)),
        i ? button('Back', () => go(undefined, i - 1), 'link') : null,
      ),
    )
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      const a = input.value()
      if (a !== undefined) go(a, i + 1)
    })
    const bar = el('progress', { max: qs.length, value: i + 1 })
    bar.setAttribute('aria-label', 'Questions done')
    return [
      rec.diagnostic.result.short
        ? el('p', {
            className: 'meta',
            textContent: `Only ${qs.length} question${qs.length === 1 ? '' : 's'} passed the answer checks, so this is a short one.`,
          })
        : null,
      el('div', { className: 'meta', textContent: `Question ${i + 1} of ${qs.length} · ${q.topic}` }),
      bar,
      form,
    ].filter(Boolean)
  }

  // --- Results, then practice for the missed topics.
  function results(rec) {
    const { questions, untested_topics } = rec.diagnostic.result,
      s = scoreDiagnostic(questions, rec.answers)
    const practice = rec.practice ?? {},
      started = s.missed.some((t) => practice[t])
    return [
      el(
        'p',
        { className: 'score' },
        el('strong', { textContent: `${s.correct} of ${s.total}` }),
        s.missed.length
          ? ` right. ${s.missed.length} topic${s.missed.length === 1 ? '' : 's'} to work on.`
          : ' right. Nothing missed.',
      ),
      el(
        'ul',
        { className: 'topics-result' },
        ...s.topics.map((t) =>
          el(
            'li',
            { className: t.missed ? 'missed' : 'known' },
            el('span', { textContent: t.name }),
            el('span', {
              className: 'tag',
              textContent: t.missed ? `missed ${t.total - t.correct} of ${t.total}` : 'got it',
            }),
          ),
        ),
      ),
      untested_topics.length
        ? el('p', { className: 'meta', textContent: 'Not checked: ' + untested_topics.join(', ') })
        : null,
      s.missed.length && !started
        ? el(
            'div',
            { className: 'row' },
            button('Practice what I missed', () => practiceAll(s.missed), 'primary'),
          )
        : null,
      s.missed.length
        ? button(
            'Save missed questions to Library',
            async (e) => {
              const b = e.currentTarget
              b.disabled = true
              try {
                await saveMistakes(
                  test.name + ' · review',
                  mistakes(questions, rec.answers),
                  key + '@' + rec.finished_at,
                )
                b.textContent = 'Saved in Library ✓'
              } catch {
                b.disabled = false
                b.textContent = 'Could not save · Retry'
              }
            },
            'link',
          )
        : null,
      ...(started ? s.missed.map((t) => topicPractice(t, practice[t])) : []),
      el(
        'details',
        {},
        el('summary', { textContent: 'Review the check' }),
        ...questions.map((q, i) => reviewed(q, rec.answers[q.id], `${i + 1}. `)),
      ),
      button(course.demo ? 'Restart demo' : 'Take a new check', start, 'link'),
    ].filter(Boolean)
  }

  async function practiceAll(topics) {
    if (queued.has(key)) return
    const todo = [...topics]
    await update(key, (r) => {
      r.practice = Object.fromEntries(topics.map((t) => [t, { state: 'queued' }]))
    })
    queued.add(key)
    current()?.show(false)
    // Two at a time keeps the wait short without tripping rate limits.
    await Promise.all(
      [1, 2].map(async () => {
        while (todo.length) await practiceTopic(todo.shift())
      }),
    )
    queued.delete(key)
  }

  async function practiceTopic(name) {
    const job = key + '|' + name
    if (running.has(job)) return
    running.add(job)
    const rec = await update(key, (r) => {
      r.practice = { ...r.practice, [name]: { state: 'loading' } }
    })
    const round = rec.finished_at
    current()?.refreshTopic(name)
    const seen = rec.diagnostic.result.questions.filter((q) => q.topic === name).map((q) => q.prompt)
    let out
    try {
      const r = await server.practice(course, test.id, topicsByName.get(name) ?? { name }, seen)
      out = r.problems.length
        ? { state: 'ok', problems: r.problems, short: r.short, answers: {} }
        : { state: 'error', message: 'No problem passed the answer checks for this topic.' }
    } catch (e) {
      out = { state: 'error', message: explain(e) }
    }
    running.delete(job)
    // Skip if the student has started a new check meanwhile.
    await update(key, (r) => {
      if (r.finished_at === round && r.practice) r.practice[name] = out
    })
    current()?.refreshTopic(name)
  }

  // Redraws one topic only, so answers being typed under the others aren't lost.
  async function refreshTopic(name) {
    const rec = await read(key)
    if (open !== view) return
    const old = [...root.querySelectorAll('section')].find((s) => s.dataset.topic === name)
    if (old) old.replaceWith(topicPractice(name, rec.practice?.[name]))
    else show(false)
  }

  function topicPractice(name, p) {
    const body = []
    if (p?.state === 'ok') {
      body.push(el('div', { className: 'meta count', textContent: countLine(p) }))
      body.push(...p.problems.map((q, i) => problem(name, q, p.answers[q.id], `${i + 1}. `)))
    } else if (p?.state === 'loading' && running.has(key + '|' + name))
      body.push(waiting('Writing problems and checking the answers…'))
    else if (p?.state === 'queued' && queued.has(key)) body.push(waiting('Up next…'))
    else
      body.push(
        el('p', {
          className: 'err',
          textContent: p?.message ?? 'That got interrupted before it finished.',
        }),
        button('Try again', () => practiceTopic(name)),
      )
    const s = el('section', {}, el('h3', { textContent: name }), ...body)
    s.dataset.topic = name
    return s
  }

  const countLine = (p) =>
    `${Object.keys(p.answers).length} of ${p.problems.length} done` +
    (p.short ? ' · fewer than usual passed the answer checks' : '')

  function problem(topic, q, given, number) {
    if (given) return reviewed(q, given.value, number)
    const input = answerInput(q, undefined, number)
    const save = async (value) => {
      const rec = await update(key, (r) => {
        r.practice[topic].answers[q.id] = { value, right: isRight(q, value) }
      })
      const section = form.closest('section'),
        card = reviewed(q, value, number)
      card.tabIndex = -1
      form.replaceWith(card)
      card.focus()
      if (section) section.querySelector('.count').textContent = countLine(rec.practice[topic])
    }
    const form = el(
      'form',
      { className: 'card' },
      input.node,
      sourceLink(q, 'Stuck? Open'),
      el(
        'div',
        { className: 'row' },
        el('button', { type: 'submit', className: 'primary', textContent: 'Check' }),
        button('Show me how', () => save(SKIPPED)),
      ),
    )
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      const a = input.value()
      if (a !== undefined) save(a)
    })
    return form
  }

  show()
}

const waiting = (text) => el('p', { className: 'waiting', role: 'status', textContent: text })

// Question prompt with radios or a number box. value() is undefined until answered.
function answerInput(q, current, number = '') {
  const node = el('fieldset', {}, el('legend', {}, rich(number + q.prompt)))
  if (q.type === 'choice') {
    const name = 'a' + Math.random().toString(36).slice(2)
    const radios = q.choices.map((c, i) =>
      el('input', { type: 'radio', name, value: String(i), checked: current === i, required: true }),
    )
    node.append(
      ...radios.map((r, i) =>
        el('label', { className: 'choice' }, r, el('span', {}, rich(q.choices[i]))),
      ),
    )
    return {
      node,
      value: () => {
        const i = radios.findIndex((r) => r.checked)
        return i < 0 ? undefined : i
      },
    }
  }
  const box = el('input', {
    type: 'text',
    autocomplete: 'off',
    required: true,
    value: typeof current === 'string' ? current : '',
    placeholder: 'A number, like 2.5 or 3/4',
  })
  box.setAttribute('aria-label', 'Your answer')
  box.addEventListener('input', () => box.setCustomValidity(''))
  node.append(box)
  return {
    node,
    value: () => {
      if (readNumber(box.value) != null) return box.value.trim()
      box.setCustomValidity('Type a number, like 2.5, -3 or 3/4.')
      box.reportValidity()
    },
  }
}

// An answered question: what you said, the right answer, how to get it, where it's taught.
function reviewed(q, answer, number) {
  const right = isRight(q, answer)
  const said =
    answer === SKIPPED || answer === undefined ? null : q.type === 'choice' ? q.choices[answer] : answer
  return el(
    'div',
    { className: 'card ' + (right ? 'right' : 'wrong') },
    el('p', { className: 'prompt' }, rich(number + q.prompt)),
    el(
      'p',
      {},
      el('strong', {
        textContent: right ? 'Right: ' : said == null ? 'Answer: ' : 'Not quite. Answer: ',
      }),
      rich(q.answer),
      !right && said != null ? el('span', { className: 'meta' }, rich(` (you said ${said})`)) : null,
    ),
    el('ol', { className: 'steps' }, ...q.solution.map((s) => el('li', {}, rich(s)))),
    sourceLink(q, 'Open'),
    el('div', { className: 'meta', textContent: checkLabel(q.check) }),
  )
}

function sourceLink(q, verb) {
  if (!/^https?:\/\//.test(q.source.url)) return null
  return el(
    'p',
    { className: 'source' },
    el('a', {
      href: q.source.url,
      target: '_blank',
      rel: 'noopener',
      textContent: `${verb} ${q.source.file_name}`,
    }),
    q.source.where ? ` (${q.source.where})` : null,
  )
}

// One line for the course list, e.g. "Last check: 5 of 7 · Dec 21".
export function quizSummary(rec) {
  if (rec?.diagnostic?.state === 'ok' && !rec.finished_at)
    return { label: 'Finish the check', note: null }
  const h = rec?.history?.at(-1)
  if (!h) return { label: 'Check what I know', note: null }
  return {
    label: 'Results and practice',
    note: `Last check: ${h.correct} of ${h.total} · ${new Date(h.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
  }
}
