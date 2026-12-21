# Sprig
Use Node 24 or newer. Run npm ci then npm start and open http://127.0.0.1:4173 on the same computer. Run npm test for checks.

Without configuration the Friday biology demo uses fictional data. For live use set CANVAS_URL to your HTTPS school Canvas origin and CANVAS_TOKEN to a student API token in the server environment. Keep credentials private. Use only on a trusted single-user computer. Any local user can read the dashboard. Notifications can show assignment names and scores.

Keep the server running for five-minute polling and the tab open for browser alerts. Restarting resets the grade baseline. Tests and homework are identified by English names. Forecasts omit drop rules, grading periods and special extra credit handling. Busy weeks count ten upcoming ungraded deadlines in seven days. Recall uses the first ten pages of a recent accessible course PDF under 8 MB, without OCR or topic matching. Verify relevance before studying.
