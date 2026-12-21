// Runs inside the Canvas page, so fetches are same-origin and carry the student's
// session cookie. No API token. Only GETs to this origin's /api/v1/.
(() => {
  if (globalThis.__radarCanvasGet) return
  globalThis.__radarCanvasGet = true

  async function getAll(path) {
    let url = new URL(path, location.origin)
    const rows = []
    while (url) {
      if (url.origin !== location.origin || !url.pathname.startsWith('/api/v1/')) throw Object.assign(Error('blocked url'), {status: 'blocked'})
      const r = await fetch(url, {credentials: 'same-origin', headers: {Accept: 'application/json+canvas-string-ids, application/json'}})
      if (!r.ok) throw Object.assign(Error('HTTP ' + r.status), {status: r.status})
      // Session-authenticated Canvas JSON is prefixed with while(1); to block JSON hijacking.
      const data = JSON.parse((await r.text()).replace(/^while\(1\);/, ''))
      if (Array.isArray(data)) rows.push(...data); else rows.push(data)
      const next = r.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/)?.[1]
      url = next ? new URL(next) : null
    }
    return rows
  }

  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (sender.id !== chrome.runtime.id || msg?.type !== 'canvas-get') return
    getAll(msg.path).then(rows => reply({ok: true, rows}), e => reply({ok: false, status: e.status ?? e.message}))
    return true
  })
})()
