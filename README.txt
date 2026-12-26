SPRIG | Canvas study buddy
Based on TomH1775/hackathon (1c7ab22) and the Sprig extension branch (ce66f17).

Extract this repository, open chrome://extensions, enable Developer mode
and choose Load unpacked. Select the extension folder with manifest.json.
Click Sprig in the toolbar. Try the quiz and Make recall cards work offline.

Today resumes the current round and schedules missed cards for another try.
Paste notes or add a PDF, Word, PowerPoint, text or Markdown file. For explicit
flashcards, type one question :: answer pair per line. Choose Quiz me for
randomized choices when at least two different answers are available.

Library lets you edit, archive, import or export decks. Exported JSON contains
questions and answers only. Keep it private if it contains class material.
Progress tracks card ratings and completed checks. Focus is a countdown
visible in the popup, without notifications. Your draft stays in local storage.

Canvas uses your existing Instructure login. Sync to update the planner.
Grade scenarios are local estimates and never change a Canvas grade.
AI features require a
local Worker in backend/ with GEMINI_API_KEY in backend/.dev.vars.
From backend/ run npm ci, then npm run dev. Keep the popup open while it works.
AI requests share your course outline and selected material with the
configured server and Google Gemini. Only use material you may share.
Never publish secrets. To test locally with sample responses, use the mock
settings in backend/.dev.vars.example and run npm run mock-gemini separately.

Run npm test from the repository root after installing backend dependencies.
The original web prototype is independent of the popup.
