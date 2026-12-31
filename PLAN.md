# BriefReady v2 · client-portal
Started 01:43:18 local. Target path live 02:43, release by 03:23. New Worker briefready-v2 only. Keep v1 intact.
## Initial audit
Ran production build, npm test (83), mocked browser suite (9, including 360), and evaluation/run.mjs (20 cached, 50/50 hits and 0 invalid out of 28 confirmed). P2–4 cross-check against BriefReady 6-hour build plan pp.3–4 and 6–9.
| Role and requirement | At start | Evidence |
|---|---|---|
| P2 quote, numbers, important words and uncertainty by item | Working | brief.test.ts evidence cases |
| Eight gap categories, unused sentences, ranked questions | Weak | Tests cover filling and ordering, generic wording in ranked |
| Reply B, saved values, date and preview | Working | Approval tests and both seven-step browser flows |
| Layout conflict, Vitest per rule | Working | One page vs separate gallery in browser and unit tests |
| P3 paste, original at every step, status with quote, manual correction | Working | flow.spec.ts verifies original, edit, quote and review |
| Editable inclusions and exclusions, suggestion notice | Working | Edit and Back checks plus rendered option screen |
| Before/after and approval, warnings, unused text | Working | Browser storage before approval, conflict alert, logic tests |
| Empty, loading, error, sample and 360 px | Working | Retry, preservation, offline sample and width checks |
| P4 save and Clear, WhatsApp and email, user sends | Working | Reload, clear dialog, encoded drafts in browser tests |
| Final brief and checklist, pending wording | Weak | Combined copy only, needs separate checklist action |
| 20 synthetic messages with hand-checked expectations | Weak | 50/50 phrase hits cached. Expectations AI-drafted, review needed |
| Full Playwright flow, demo, pitch, README | Weak | Old two widths pass. Need new two-device script and limits |
| Backup recording and outside first-time user timing | Missing | No v2 video or outside timing yet |
| Client link, D1, threads, approval queue, confirmation and QR | Missing | No client routes in baseline |
- [x] Audit
- [ ] D1, link and security
- [ ] Client workflow, review and confirmation
- [ ] QA, documentation and live deployment
Next: provision isolated D1 and validate token access.
- [x] D1 and migrations local and remote. Worker-only secret approved and set. Access suite passed in SQLite and local Worker.
- [x] Five business message tests passed. Role routes, questions and confirmation implemented.
- [ ] Two-context run and link-to-approval deployment. V2 address https://briefready-v2.briefready-studio-4187.workers.dev
Next: verify separate contexts and send the initial release.
- [x] 02:09:13 real Gemini two-context pass on v2 (before the minute 60 target). D1 approval, suggested question, rejection, option selection and final confirmation, no console errors.
- [x] Local project revision fixes. 7 SQLite integration tests, separate browser sign-off and 360 px editing/disable flow.
- [x] 20 fresh Gemini analyses cached (48/50 phrases; 0 invalid of 45 Confirmed). Five real business cases caught an invented quote when evidence was absent. Now 27 distinct prompts across five businesses after a regression test.
Next: security hardening, review mobile and desktop evidence, record demo, finish docs. Release only briefready-v2.
