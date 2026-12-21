// Finds Canvas file links in HTML (assignment descriptions). Works without DOMParser
// so it runs in the service worker and in Node tests.
const entities = {amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' '}
const decode = s => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e) => entities[e])
const text = html => decode(html.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim()

// Returns [{id, course_id, name}] for every link to a file on `origin`.
export function fileLinks(html, origin) {
  if (!html) return []
  const out = new Map()
  for (const [, attrs, inner] of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const urls = [...attrs.matchAll(/\b(?:href|data-api-endpoint)\s*=\s*(["'])(.*?)\1/gi)].map(m => decode(m[2]))
    for (const raw of urls) {
      let url
      try { url = new URL(raw, origin) } catch { continue }
      if (url.origin !== origin) continue
      const m = url.pathname.match(/^(?:\/api\/v1)?(?:\/courses\/(\d+))?\/files\/(\d+)(?:\/|$)/)
      if (!m) continue
      const title = attrs.match(/\btitle\s*=\s*(["'])(.*?)\1/i)?.[2]
      if (!out.has(m[2])) out.set(m[2], {id: m[2], course_id: m[1] ?? null, name: text(inner) || (title && decode(title)) || 'File ' + m[2]})
      break
    }
  }
  return [...out.values()]
}
