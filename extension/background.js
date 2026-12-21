import {fetchSnapshot, STORAGE_KEY} from './fetcher/snapshot.mjs'

const CANVAS = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.instructure\.com\//i
export const isCanvas = url => !!url && CANVAS.test(url)

// Clicking the toolbar icon opens the side panel; it is only enabled on Canvas tabs.
chrome.sidePanel.setPanelBehavior({openPanelOnActionClick: true}).catch(() => {})

async function syncPanel(tabId, url) {
  await chrome.sidePanel.setOptions({tabId, path: 'sidepanel/index.html', enabled: isCanvas(url)}).catch(() => {})
}
chrome.tabs.onUpdated.addListener((tabId, info, tab) => { if (info.url || info.status === 'complete') syncPanel(tabId, tab.url) })
chrome.tabs.onActivated.addListener(async ({tabId}) => syncPanel(tabId, (await chrome.tabs.get(tabId)).url))
chrome.runtime.onInstalled.addListener(async () => {
  for (const t of await chrome.tabs.query({})) syncPanel(t.id, t.url)
})

// Asks the content script in the Canvas tab to do the GET, injecting it if the tab
// was open before the extension loaded.
async function canvasGet(tabId, path) {
  let res
  try {
    res = await chrome.tabs.sendMessage(tabId, {type: 'canvas-get', path})
  } catch {
    await chrome.scripting.executeScript({target: {tabId}, files: ['content/canvas-get.js']})
    res = await chrome.tabs.sendMessage(tabId, {type: 'canvas-get', path})
  }
  if (!res?.ok) throw Object.assign(Error('Canvas ' + res?.status), {status: res?.status})
  return res.rows
}

let running = null
async function refresh(tabId) {
  const tab = await chrome.tabs.get(tabId)
  if (!isCanvas(tab.url)) throw Error('Open a Canvas page first')
  const origin = new URL(tab.url).origin
  await chrome.storage.local.set({status: {state: 'loading', at: new Date().toISOString()}})
  try {
    const snapshot = await fetchSnapshot(path => canvasGet(tabId, path), origin)
    await chrome.storage.local.set({[STORAGE_KEY]: snapshot, status: {state: 'ok', at: snapshot.fetched_at}})
    return snapshot
  } catch (e) {
    const signedOut = e.status === 401 || e.status === 403
    await chrome.storage.local.set({status: {state: 'error', at: new Date().toISOString(), message: signedOut ? 'Sign in to Canvas in this tab, then refresh.' : String(e.message || e)}})
    throw e
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type !== 'refresh' || sender.url !== chrome.runtime.getURL('sidepanel/index.html')) return
  running ??= refresh(msg.tabId).finally(() => { running = null })
  running.then(s => reply({ok: true, courses: s.courses.length}), e => reply({ok: false, error: String(e.message || e)}))
  return true
})
