# Canvas Radar (Chrome extension)

Load it: open `chrome://extensions`, turn on Developer mode, choose **Load unpacked**, and pick this `extension/` folder. Open any `*.instructure.com` page while signed in, then click the toolbar icon to open the side panel.

How it reads Canvas: a content script in the Canvas tab makes same-origin GETs to `/api/v1/` with the student's own session cookie. There is no API token. The service worker drives it (`fetcher/snapshot.mjs`) and saves a snapshot to `chrome.storage.local` under `snapshot`, shaped by `schema/course-snapshot.json`.

Fetched per course: assignment groups with assignments and the student's submission, and modules with items. File links come from assignment descriptions and `File` module items only. The course Files list is never called, because it returns 403 for students.

Test coverage: each upcoming test in the side panel has a **What's on it?** button. The service worker asks the Worker (`backend/`, URL in `config.js`) which files to read, downloads them with the student's Canvas cookies (`fetcher/coverage.mjs`), and posts them to `/coverage`. The result is saved under `coverage:<course id>:<test id>`. Canvas file downloads redirect to `*.inscloudgate.net`, hence that host permission. Check this on a real course: if downloads fail, the topics come from titles only and the panel says so.

Check and practice: once a test has topics, **Check what I know** opens a 5 to 8 question check (`sidepanel/quiz.mjs`). Nothing is marked until the end. **Practice what I missed** then gets 3 to 5 problems for each missed topic, with worked solutions and a link to the teacher's file in Canvas. Answers and past scores are saved only in `chrome.storage.local`, under `quiz:<course id>:<test id>`. Scores and grades are stripped from the course before it is sent to the Worker. If nothing is coming up, the panel shows the course's last test instead.

Tests: `npm test` from the repo root (run `npm ci` in `backend/` first, since its tests are picked up too).
