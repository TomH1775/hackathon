# Canvas Radar (Chrome extension)

Load it: open `chrome://extensions`, turn on Developer mode, choose **Load unpacked**, and pick this `extension/` folder. Open any `*.instructure.com` page while signed in, then click the toolbar icon to open the side panel.

How it reads Canvas: a content script in the Canvas tab makes same-origin GETs to `/api/v1/` with the student's own session cookie. There is no API token. The service worker drives it (`fetcher/snapshot.mjs`) and saves a snapshot to `chrome.storage.local` under `snapshot`, shaped by `schema/course-snapshot.json`.

Fetched per course: assignment groups with assignments and the student's submission, and modules with items. File links come from assignment descriptions and `File` module items only. The course Files list is never called, because it returns 403 for students.

Tests: `npm test` from the repo root.
