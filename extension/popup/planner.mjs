import { el, button } from './dom.mjs'
import { activity, day, deadlines, forecast, needed } from '../lib/study.mjs'
import { update } from './store.mjs'

const meta = (t) => el('p', { className: 'meta' }, t)
const row = (...kids) => el('div', { className: 'row' }, ...kids)
const dateLabel = (value) =>
  new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
export function progress(root, all) {
  const { history, week, streak, today } = activity(all)
  const { days, goal, decks } = all.library
  const high = Math.max(...week.map((x) => x.n), 1)
  const chart = el('div', { className: 'week' })
  for (const { day: date, n } of week) {
    const label = new Date(date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' })
    const bar = el('i')
    bar.style.height = (n ? Math.max(4, Math.round((n / high) * 59)) : 2) + 'px'
    chart.append(el('div', { className: n ? 'filled' : '' }, el('strong', {}, String(n)), bar, label))
  }
  const completed = Object.values(days).reduce((sum, v) => sum + v.reviews, 0)
  const marked = Object.values(days).reduce((sum, v) => sum + v.known, 0)
  const slider = el('input', { type: 'range', min: 1, max: 40, step: 1, value: goal })
  slider.setAttribute('aria-label', 'Daily goal')
  const value = el('strong', {}, goal + ' answers')
  slider.oninput = () => (value.textContent = slider.value + ' answers')
  slider.onchange = () =>
    update('library', (l) => {
      l.goal = Number(slider.value)
    })
  const active = decks.filter((d) => !d.archived).flatMap((d) => d.cards)
  const difficult = active.filter((c) => c.misses && c.stage === 0)
  const card = el(
    'section',
    { className: 'card' },
    row(el('strong', {}, today + ' today'), el('span', {}, streak + '-day streak')),
    chart,
    meta('Card ratings and questions from finished quizzes.'),
    row('Daily goal', value),
    slider,
  )
  const totals = row(el('span', {}, completed + ' card reviews'), el('span', {}, marked + ' known'))
  const list = history
    .slice(0, 10)
    .map((h) =>
      el(
        'div',
        { className: 'history' },
        row(el('strong', {}, h.title), el('strong', {}, h.correct + ' / ' + h.total)),
        meta(
          dateLabel(h.at) +
            ' · ' +
            (h.reviewCount != null
              ? h.reviewCount + ' to review'
              : h.missed?.length
                ? 'Review ' + h.missed.join(', ')
                : 'All correct'),
        ),
      ),
    )
  root.replaceChildren(
    el('h2', {}, 'Your week'),
    card,
    totals,
    meta(active.length + ' active cards · ' + difficult.length + ' need another try'),
    el('h3', {}, 'Recent quizzes'),
    ...list,
  )
  if (!history.length) root.append(meta('Finish a quiz to see scores and missed topics here.'))
}

export function planner(root, snap) {
  root.replaceChildren()
  if (!snap) return
  const jobs = deadlines(snap)
  const week = jobs.filter((j) => !j.late && day(j.a.due_at) < day(new Date(), 7))
  const overdue = jobs.filter((j) => j.late)
  const list = el('div')
  const heading = el(
    'summary',
    {},
    'Planner · ' +
      week.length +
      ' due within 7 days' +
      (overdue.length ? ' · ' + overdue.length + ' missing' : ''),
  )
  const details = el('details', {}, heading)
  const select = el('select')
  select.setAttribute('aria-label', 'Filter assignments by course')
  select.append(el('option', { value: '' }, 'All courses'))
  for (const c of snap.courses) select.append(el('option', { value: c.id }, c.name))
  const draw = () => {
    list.replaceChildren()
    const filtered = jobs.filter((j) => !select.value || j.course.id === select.value)
    if (!filtered.length) list.append(meta('No pending dated items in the last sync.'))
    for (const { course, a, late } of filtered) {
      const when = new Date(a.due_at).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
      const item = el(
        'div',
        { className: 'history' },
        el('strong', {}, a.name),
        meta(course.name + ' · ' + (late ? 'Missing · ' : '') + when),
      )
      if (
        typeof a.html_url === 'string' &&
        a.html_url.startsWith(course.origin + '/') &&
        /^https:\/\/[\w.-]+\.instructure\.com\//.test(a.html_url)
      ) {
        item.append(el('a', { href: a.html_url, target: '_blank', rel: 'noopener' }, 'Open assignment'))
      }
      const estimate = forecast(course, a.id, 85)
      if (estimate != null) {
        const range = el('input', { type: 'range', min: 0, max: 100, value: 85 })
        range.setAttribute('aria-label', 'Expected percentage for ' + a.name)
        const preview = el('strong')
        range.oninput = () => {
          preview.textContent =
            range.value + '% on this → ' + forecast(course, a.id, +range.value) + '% in class'
        }
        range.oninput()
        const target = el('select')
        target.setAttribute('aria-label', 'Target course grade for ' + a.name)
        for (const pct of [70, 75, 80, 85, 90, 95, 100])
          target.append(el('option', { value: pct, selected: pct === 90 }, 'Course goal · ' + pct + '%'))
        const required = el('p', { className: 'meta' })
        target.onchange = () => {
          const mark = needed(course, a.id, +target.value)
          required.textContent =
            mark == null
              ? 'This assignment alone cannot reach that goal.'
              : mark === 0
                ? 'You would still meet this goal with a zero.'
                : 'Aim for at least ' + mark + '% on this assignment.'
        }
        target.onchange()
        item.append(
          el(
            'details',
            { className: 'estimate' },
            el('summary', {}, 'What if?'),
            range,
            preview,
            target,
            required,
            meta(
              'Estimate from graded points and group weights. Assumes only this item changes. Canvas policies can differ.',
            ),
          ),
        )
      }
      list.append(item)
    }
  }
  select.onchange = draw
  draw()
  details.append(select, list)
  root.append(details)
}

// Save a finish timestamp, so closing the toolbar popup doesn't lose the clock.
export async function focusClock(buttonEl, box) {
  let { clock } = await chrome.storage.local.get('clock')
  const running = () => clock?.end > 0
  function remaining() {
    return Math.max(0, running() ? clock.end - Date.now() : clock?.left || 0)
  }
  function tick() {
    const total = Math.ceil(remaining() / 1000)
    if (!total && clock && !box.hidden && box.querySelector('button')?.textContent === 'Pause') {
      box.hidden = true
      menu()
    }
    buttonEl.textContent = !clock
      ? '◷  Focus'
      : !total
        ? '✓ Finished'
        : (running() ? '◷ ' : 'Ⅱ ') + Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0')
  }
  async function set(next) {
    clock = next
    tick()
    await chrome.storage.local.set({ clock })
    box.hidden = true
    buttonEl.setAttribute('aria-expanded', 'false')
  }
  function menu() {
    box.hidden = !box.hidden
    buttonEl.setAttribute('aria-expanded', !box.hidden)
    if (box.hidden) return
    if (!clock)
      box.replaceChildren(
        el('strong', {}, 'Focus for'),
        ...[5, 15, 25].map((n) => button(n + ' min', () => set({ end: Date.now() + n * 60000 }))),
      )
    else
      box.replaceChildren(
        ...[
          el('strong', {}, remaining() ? 'Focus session' : 'Time for a break'),
          remaining()
            ? button(running() ? 'Pause' : 'Resume', () =>
                set(running() ? { left: remaining() } : { end: Date.now() + remaining() }),
              )
            : null,
          button('Reset', () => set(null)),
        ].filter(Boolean),
      )
  }
  buttonEl.onclick = menu
  tick()
  setInterval(tick, 1000)
}
