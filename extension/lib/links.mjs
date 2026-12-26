export function target(href, base) {
  try {
    const u = new URL(href, base)
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.port ||
      !u.hostname.includes('.') ||
      /(\.local|\.internal|\.\d+|\.localhost)$/.test(u.hostname)
    )
      return
    if (u.hostname === 'docs.google.com') {
      const doc = u.pathname.match(/^\/(document|presentation)\/(?:u\/\d+\/)?d\/([\w-]+)/)
      if (doc)
        return new URL(
          '/' + doc[1] + '/d/' + doc[2] + (doc[1] === 'document' ? '/export?format=txt' : '/export/pdf'),
          u.origin,
        )
    }
    const drive = u.hostname === 'drive.google.com' && u.pathname.match(/\/file\/d\/([\w-]+)/)
    if (drive) return new URL('https://drive.google.com/uc?export=download&id=' + drive[1])
    if (u.origin === base && /^\/(?:courses\/\d+\/)?files\/\d+\/?$/.test(u.pathname))
      u.pathname = u.pathname.replace(/\/?$/, '/download')
    u.hash = ''
    return u
  } catch {}
}
export function sources(root, base) {
  const list = []
  for (const a of root.querySelectorAll('a[href]')) {
    const url = target(a.getAttribute('href'), base)
    const label = a.textContent.trim().slice(0, 110)
    a.remove()
    if (
      !url ||
      list.some((l) => l.url.href === url.href) ||
      /answer\s*key|solutions?\b/i.test(label + ' ' + url.pathname)
    )
      continue
    list.push({ url, label: label || url.hostname })
  }
  return list
    .sort(
      (a, b) =>
        Number(/study guide|review/i.test(b.label)) - Number(/study guide|review/i.test(a.label)),
    )
    .slice(0, 8)
}
export function extract(root) {
  root
    .querySelectorAll('script,style,iframe,object,nav,footer,form,button,svg,noscript')
    .forEach((n) => n.remove())
  const body = root.querySelector('main,article,[role=main],#content') || root
  body.querySelectorAll('p,li,br,div,tr,h1,h2,h3').forEach((n) => n.after('\n'))
  return body.textContent.slice(0, 150000)
}
export async function readLink(url, school) {
  const r = await fetch(url, {
    credentials: url.origin === school ? 'include' : 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(18000),
  })
  if (!r.ok || /accounts\.google\.com|\/login\b/.test(r.url)) throw Error()
  const type = r.headers.get('content-type') || ''
  if (Number(r.headers.get('content-length')) > 15000000) throw Error()
  const blob = await r.blob()
  if (blob.size > 15000000) throw Error()
  if ((await blob.slice(0, 5).text()) === '%PDF-') return { file: new File([blob], 'Guide.pdf') }
  if (type.includes('text/plain')) return { text: await blob.text() }
  if (!type.includes('html')) throw Error()
  const t = document.createElement('template')
  t.innerHTML = await blob.text()
  if (t.content.querySelector('input[type=password]')) throw Error()
  return { text: extract(t.content) }
}
