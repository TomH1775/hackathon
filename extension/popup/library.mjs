import { el, button, rich } from './dom.mjs'
import { update, read } from './store.mjs'
import {
  day,
  makeDeck,
  migrate,
  session,
  current,
  record,
  due,
  options,
  normalize,
  parseDeck,
  shuffle,
} from '../lib/study.mjs'

const text = (value, cls = 'meta') => el('p', { className: cls }, value)
const row = (...kids) => el('div', { className: 'row' }, ...kids)
const main = (label, fn) => button(label, fn, 'primary')
const link = (label, fn) => button(label, fn, 'link')
const save = (fn) => update('library', fn)
const input = (props, label) => {
  const field = el('input', props)
  field.setAttribute('aria-label', label)
  return field
}

export async function init() {
  const { library, deck } = await chrome.storage.local.get(null)
  if (!library) await chrome.storage.local.set({ library: migrate(deck) })
}

export function saveMistakes(name, pairs, source) {
  return save((lib) => {
    if (lib.decks.some((d) => d.source === source)) return
    lib.decks.unshift({ ...makeDeck(name, pairs), source })
  })
}

export function createLibrary(root, show, home, add) {
  const display = (...kids) => {
    show()
    root.replaceChildren(link('‹ Back', home), ...kids)
    scrollTo(0, 0)
  }
  function manage(box, lib) {
    const query = input({ type: 'search', placeholder: 'Search decks or card text' }, 'Search decks')
    const list = el('div')
    const message = text('')
    const file = input({ type: 'file', accept: '.json,application/json', hidden: true }, 'Import deck')
    file.onchange = async () => {
      try {
        const f = file.files[0]
        if (!f) return
        if (f.size > 1000000) throw Error('File too large')
        const deck = parseDeck(await f.text())
        await save((l) => l.decks.unshift(deck))
        detail(deck)
      } catch {
        message.textContent = 'Choose a Sprig JSON deck with 1–100 cards.'
      }
    }
    let archive = false
    const toggle = link('Archived', () => {
      archive = !archive
      toggle.textContent = archive ? 'Active decks' : 'Archived'
      draw()
    })
    const draw = () => {
      const term = query.value.toLowerCase().trim()
      const items = lib.decks.filter(
        (d) =>
          !!d.archived === archive &&
          [d.name, ...d.cards.flatMap((c) => [c.q, c.a || ''])].some((t) =>
            t.toLowerCase().includes(term),
          ),
      )
      list.replaceChildren(
        ...items.map((d) => {
          const ready = d.cards.filter((c) => !c.due || c.due <= day()).length
          const next = d.cards.map((c) => c.due).sort()[0]
          const meta =
            d.cards.length +
            (d.cards.length === 1 ? ' card · ' : ' cards · ') +
            (ready
              ? ready + ' due'
              : 'Next ' +
                new Date(next + 'T12:00:00').toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                }))
          const b = button('', () => detail(d), 'tile')
          b.append(el('b', {}, ready ? '▤' : '✓'), el('span', {}, d.name, el('small', {}, meta)), '›')
          return b
        }),
      )
      if (!items.length)
        list.append(
          text(
            term
              ? 'No matching cards.'
              : archive
                ? 'You have no archived decks.'
                : 'Make a deck from your notes or try the sample below.',
            'notice',
          ),
        )
    }
    query.oninput = draw
    const sample = link('Try a biology deck', () =>
      create('Cell biology', [
        ['Which structure contains the cell’s genetic material in a typical animal cell?', 'Nucleus'],
        ['Which organelle releases energy from food during aerobic respiration?', 'Mitochondrion'],
        ['Which cell structure builds proteins?', 'Ribosome'],
        ['Which organelle carries out photosynthesis?', 'Chloroplast'],
        ['What controls what enters and leaves the cell?', 'Cell membrane'],
      ]),
    )
    box.replaceChildren(
      row(el('h2', {}, 'My decks'), main('+ New deck', add)),
      query,
      row(
        toggle,
        link('Import deck', () => file.click()),
      ),
      file,
      message,
      list,
      sample,
    )
    draw()
  }
  function detail(d) {
    const ready = due({ decks: [d] })
    const all = d.cards.map((c) => [d.id, c.id])
    const archive = async () => {
      await save((l) => {
        const deck = l.decks.find((x) => x.id === d.id)
        deck.archived = !deck.archived
        if (l.session?.pairs.some(([id]) => id === d.id)) delete l.session
      })
      home()
    }
    const controls = d.archived
      ? [main('Restore deck', archive)]
      : [
          row(
            main(ready.length ? 'Review ' + ready.length + ' due' : 'Practice all', () =>
              start(ready.length ? ready : all),
            ),
            button('Quiz me', () => start(shuffle(all), 'quiz')),
          ),
          row(
            link('Shuffle all', () => start(shuffle(all))),
            link('Edit cards', () => editor(d)),
            link('Export', () => download(d)),
            link('Archive', archive),
          ),
        ]
    display(
      el('h2', {}, d.name),
      text(
        d.cards.length + (d.cards.length === 1 ? ' card · ' : ' cards · ') + ready.length + ' due today',
      ),
      ...controls,
      ...d.cards.map((c) =>
        el(
          'details',
          {},
          el('summary', {}, rich(c.q)),
          el('p', {}, rich(c.a || 'Open response')),
          text(c.due ? 'Review on ' + c.due : 'New card'),
        ),
      ),
    )
  }
  function download(d) {
    const data = JSON.stringify({ name: d.name, cards: d.cards.map(({ q, a }) => ({ q, a })) }, null, 2)
    const a = el('a', {
      href: URL.createObjectURL(new Blob([data], { type: 'application/json' })),
      download: 'Sprig-' + d.name.replace(/[^\w -]/g, '_') + '.json',
    })
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
  function editor(d) {
    const title = input({ value: d.name, required: true, maxLength: 90 }, 'Deck name')
    const list = el('div')
    const error = text('', 'err')
    const form = el('form')
    const rows = []
    function addCard(c) {
      const q = el('textarea', {
        rows: 2,
        placeholder: 'Question',
        value: c?.q || '',
        required: true,
        maxLength: 2000,
      })
      const a = el('textarea', {
        rows: 2,
        placeholder: 'Answer (optional)',
        value: c?.a || '',
        maxLength: 2000,
      })
      q.setAttribute('aria-label', 'Question')
      a.setAttribute('aria-label', 'Answer')
      const group = el(
        'div',
        { className: 'card' },
        q,
        a,
        link('Remove card', () => group.remove()),
      )
      rows.push({ group, q, a, c })
      list.append(group)
      if (!c) q.focus()
    }
    d.cards.forEach(addCard)
    form.append(
      el('label', {}, 'Deck name', title),
      list,
      link('+ Add a card', () => addCard()),
      error,
      row(
        button('Cancel', () => detail(d)),
        el('button', { type: 'submit', className: 'primary' }, 'Save changes'),
      ),
    )
    form.onsubmit = async (e) => {
      e.preventDefault()
      const edits = rows.filter((r) => list.contains(r.group))
      if (
        edits.length < 1 ||
        edits.length > 100 ||
        !title.value.trim() ||
        edits.some((r) => !r.q.value.trim())
      ) {
        error.textContent = 'Give your deck a name and include 1–100 questions.'
        return
      }
      const next = {
        ...d,
        name: title.value.trim(),
        cards: edits.map((r, id) => {
          const q = r.q.value.trim(),
            a = r.a.value.trim() || null
          return q === r.c?.q && a === r.c?.a ? { ...r.c, id } : { id, q, a, stage: 0 }
        }),
      }
      await save((l) => {
        l.decks = l.decks.map((x) => (x.id === d.id ? next : x))
        if (l.session?.pairs.some(([id]) => id === d.id)) delete l.session
      })
      detail(next)
    }
    display(
      el('h2', {}, 'Edit deck'),
      text('Changed cards become due today. Saving ends any round using this deck.'),
      form,
    )
  }
  async function create(name, pairs, kind = 'recall') {
    const deck = makeDeck(name, pairs)
    const lib = await save((l) => {
      l.decks.unshift(deck)
      const pairs = deck.cards.map((c) => [deck.id, c.id])
      l.session = session(kind === 'quiz' ? shuffle(pairs) : pairs, kind)
    })
    draw(lib)
  }
  async function start(pairs, mode) {
    if (!pairs.length) return
    draw(
      await save((l) => {
        l.session = session(pairs, mode)
      }),
    )
  }
  function draw(lib) {
    const { session: s } = lib
    if (!s) return home()
    const n = s.pairs.length
    if (s.i === n) {
      const hit = n - s.again.length
      display(
        el('h2', {}, 'Round complete'),
        el('p', { className: 'score' }, el('strong', {}, hit + ' of ' + n), ' marked as known'),
        text(
          s.again.length
            ? 'Missed cards stay due. Try another round with just those cards.'
            : 'All caught up for this round. Come back on the next review date.',
          'notice',
        ),
        row(
          s.again.length
            ? main('Retry ' + s.again.length + ' missed', () => start(s.again, s.mode))
            : null,
          button('Done', home),
        ),
        text('The review gaps grow from 1 to 3, 7, 14, 30 and 60 days as you remember each card.'),
      )
      return
    }
    const { deck, card } = current(lib)
    const result = el('div', { className: 'answer' })
    result.setAttribute('aria-live', 'polite')
    const entry = el('div'),
      tools = row()
    const prompt = el('p', { className: 'prompt' }, rich(card.q))
    const choices = s.mode === 'quiz' ? options(card, deck) : []
    const field = el('textarea', {
      rows: 2,
      maxLength: 500,
      placeholder: 'Type an answer or say it aloud',
    })
    field.setAttribute('aria-label', 'Your answer')
    let locked = false
    async function next(known) {
      if (locked) return
      locked = true
      try {
        const updated = await save((l) => record(l, s.token, s.i, known))
        if (root.contains(result)) draw(updated)
      } catch {
        result.append(text('Could not save your rating. Check storage and try again.', 'err'))
      } finally {
        locked = false
      }
    }
    function reveal(response) {
      const typed = response.trim()
      const match = typed && card.a ? normalize(typed) === normalize(card.a) : null
      entry.replaceChildren()
      tools.replaceChildren()
      if (typed) entry.append(text('You answered “' + typed + '”'))
      const verdict = match === true ? 'Exact match' : match === false ? 'Compare your answer' : 'Answer'
      result.append(
        el(
          'div',
          { className: 'feedback ' + (match === false ? 'wrong' : 'right') },
          el('small', { className: 'eyebrow' }, card.a ? verdict : 'Self-check'),
          rich(card.a || 'Explain the idea in your own words. Check your notes before rating it.'),
        ),
      )
      if (choices.length) {
        tools.append(main(match ? 'Correct · Next' : 'Review again · Next', () => next(match)))
      } else {
        tools.append(
          button('Review again', () => next(false)),
          main('Got it', () => next(true)),
        )
      }
      tools.lastChild.focus({ preventScroll: true })
      tools.scrollIntoView({ block: 'nearest' })
    }
    if (choices.length) {
      for (const choice of choices) entry.append(button(choice, () => reveal(choice), 'option'))
    } else {
      entry.append(field)
      if (card.a && card.a.length > 1)
        tools.append(
          link('Hint', (e) => {
            e.currentTarget.textContent = card.a
              .split(/\s+/)
              .slice(0, 6)
              .map((w) => w[0] + '·'.repeat(Math.min(8, w.length - 1)))
              .join(' ')
          }),
        )
      tools.append(main('Reveal answer', () => reveal(field.value)))
      field.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault()
          reveal(field.value)
        }
      }
    }
    display(
      el(
        'small',
        { className: 'eyebrow' },
        (choices.length ? 'QUIZ' : 'RECALL') + '  /  ' + (s.i + 1) + ' OF ' + n,
      ),
      el('h2', {}, deck.name),
      el('progress', { max: n, value: s.i + 1 }),
      el('div', { className: 'card' }, prompt, entry, result, tools),
      text(
        s.mode === 'quiz' && !choices.length
          ? 'No distinct choices for this card. Rate your answer after revealing it.'
          : 'Your progress saves when you advance.',
      ),
    )
  }
  return { manage, create, start, resume: async () => draw(await read('library')) }
}
