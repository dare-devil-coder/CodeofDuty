# BriefReady v2: finish every role and add a real client workflow

## Goal
Upgrade the working BriefReady app in this repository into two separate experiences, freelancer and client, and complete everything the build plan PDF assigns to Persons 2, 3 and 4. I have 2 hours, then I test. Note the start time with `date`. Finish within 100 minutes.

## Working rules
- Build on the existing code. Read README, PLAN.md and only the files you need. Do not rewrite what works.
- Do not stop for design or code choices: decide, and note it in README. Ask me one short question only if a wrong guess would be costly to undo, and keep working meanwhile.
- I approve: editing files in this project, installing packages, running tests, committing, creating a free Cloudflare D1 database, and deploying. Not approved: paid services, deleting existing resources, force-push, changing `main`, publishing secrets.
- Loop for every feature: build, run, test as a user, fix, retest. If an error survives 3 attempts, read official docs and take a simpler approach. Never weaken a test or fake a result.
- Save usage: no sub-agents, no long logs, run targeted tests while fixing. Keep PLAN.md updated so a new session can resume.
- Use relevant skills you have (frontend design, Cloudflare, testing, browser).
- Protect the submitted app: work on a new git branch `client-portal`, and deploy under a new Worker name `briefready-v2`. Do not redeploy over the existing Worker.
- Never display or commit `.dev.vars`.

## Step 0: audit (10 minutes)
The other roles were largely built already. Make a table in PLAN.md of every item below and every PDF item for P2, P3, P4: Working / Weak / Missing, based on running it, not on the README. Then fix Weak and Missing ones.
- P2 logic: quote check, number and key-word check, hedge words, gap checklist, unused sentences, ranked questions, reply merge with date and old/new values, conflict detector, unit tests.
- P3 interface: all screens, original message always visible, label correction, editable options marked "Suggestion, not yet chosen", approval before changes, warnings, loading/empty/error states, 360 px.
- P4 output and QA: drafts with Clear, WhatsApp and email links (user presses send), final brief and checklist with copy, "To be confirmed", 20 test messages, Playwright full flow, README, demo script, pitch.

## The new workflow (main work)
The CLIENT answers and questions things. The freelancer never answers for the client, and the AI never does either.

### Freelancer side (`/` and `/f/...`)
1. Paste the message; review Confirmed / Unclear / Missing with quotes; correct labels.
2. Review the drafted questions and two options. Edit, add, remove, reorder.
3. "Create client link": copy, WhatsApp, email, and a QR code.
4. Project page showing status: Not opened / Waiting for client / Client replied / Needs your answer / Waiting for final confirmation / Confirmed.
5. See the client's answers and the client's own questions. Reply to them. Ask follow-ups.
6. Review every proposed change as old value, new value, who said it and when. Approve, reject, or send back with a follow-up. Nothing changes without approval.
7. When open items are handled, send the brief to the client for confirmation. After they confirm, copy the brief and checklist. Unanswered items stay "To be confirmed".

### Client side (`/c/{token}`), separate layout, no login, phone first
- Plain, friendly language. No words like "scope", "label" or "Unclear".
- Shows their original message and "Here is what we understood"; each item: Correct / Change this (with comment).
- One question at a time with progress: why it matters in one line, tappable example answers, "Other", "I'm not sure", and "Explain this to me".
- "Ask a question" on any question or option. It goes to the freelancer; the client sees the reply in the same thread.
- The two options compared simply. Choose A, B, or "Neither, I want changes" with text. "Add something else I need".
- Review all answers before sending. Can come back later with the same link.
- Final step: read the brief, then "Yes, this is right" or "Something is wrong".
- Both sides have a Refresh action and check for updates every 15 seconds while the page is open.

## Question quality (this matters most)
- Questions come from this client's message, never a fixed generic list. Cover the gaps: pages, features, content (who supplies text and photos), deadline, budget, what "done" means, hosting, upkeep.
- Never ask what is already confirmed. One thing per question. No jargon. Ask at most 7 in the first round, most important first.
- Vague answers ("soon", "not too expensive", "maybe") stay Unclear and produce one specific follow-up for the freelancer to approve, for example asking for a date.
- "I'm not sure" is valid: keep it "To be confirmed" and offer a simple suggestion clearly marked as a suggestion.
- Test question quality on 5 different business messages (cake shop, tutor, clinic, gym, portfolio) and fix generic or repeated questions.

## Data and privacy
- Use Cloudflare D1 (free plan) with migrations. This replaces the old "no database" rule because a link must work on another device. Keep localStorage only for unsent drafts.
- Two different random tokens per project (at least 128 bits): one for the client, one for the freelancer. Store only hashes. Client requests must never return freelancer-only data, and a client token must never work as a freelancer token.
- Keep the freelancer's private link recoverable in their browser, with a "copy my private link" button and a warning not to share it.
- Zod validation, parameterised queries, size limits, rate limits, safe text rendering. Link expires after 14 days; freelancer can disable or delete it.
- Keep phone and email masking before Gemini. Update the privacy note: data is now stored on the server; use made-up data only.
- Reject approval of outdated changes if the client updated the answer meanwhile.
- Keep "paste reply manually" as a fallback for clients who answer on WhatsApp.

## Design
Looks like a purposeful working tool, not an AI template: off-white, dark text, one accent, thin borders, no purple gradients, sparkles, emojis or marketing filler. Client side is calmer and simpler than freelancer side. Keep honesty labels.

## Order (keep it always working)
1. Audit. 2. Database, tokens, client link. 3. Client answers, then freelancer review. 4. Two-way questions and follow-ups. 5. Final confirmation and brief with a dated decision history. 6. QR code, polish, tests, docs.
By minute 60 the path link -> client answers -> freelancer approves -> brief must work on the live v2 URL. If late, cut QR and polish first, never security or approval.

## Tests (you run them all)
- Keep existing tests passing. Regression cases: "Don't choose B" does not select B; "No online payment" is not a wanted feature; "maybe a gallery" does not make the menu unclear.
- Unit and integration tests for tokens, access rules, state changes, stale approval, expired and disabled links.
- Playwright with TWO separate browser contexts (freelancer and client, client at 360 px) through the whole workflow, including a client question, a freelancer reply, a vague answer, a follow-up, rejection and final confirmation.
- Run that full flow on the live v2 URL with real Gemini, check screenshots and console errors, fix, and repeat until clean.

## Done
Live v2 URL passes the full two-person workflow; build, unit and browser tests pass; README and DEMO.md (3-minute two-device demo and 10-minute manual test) updated; committed and `client-portal` pushed if a remote exists.

## Final report
Live URL; each feature Passed / Failed / Not tested and how; what is still weak; manual test steps. Then explain in 8 short lines how the client link works and stays private, so I can answer judges.