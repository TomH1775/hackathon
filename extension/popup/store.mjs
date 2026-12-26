// One saved record per test under quiz:<course>:<test>:
// {diagnostic: {state, result?, message?}, answers: {q1: ...}, position, finished_at,
//  practice: {<topic>: {state, problems?, answers: {q1: {value, right}}, message?}},
//  history: [{at, correct, total, missed}]}
// Changes are applied one after another so parallel downloads can't overwrite each other.
let queue = Promise.resolve()

export async function read(key) {
  return (await chrome.storage.local.get(key))[key] ?? {}
}

export function update(key, change) {
  const next = queue.then(async () => {
    const rec = await read(key)
    change(rec)
    await chrome.storage.local.set({ [key]: rec })
    return rec
  })
  queue = next.catch(() => {})
  return next
}
