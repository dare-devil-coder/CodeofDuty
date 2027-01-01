# BriefReady v2

[Open the two-device workspace](https://briefready-v2.briefready-studio-4187.workers.dev) · [Demo and manual checks](DEMO.md) · [Backup recording](demo/BriefReady-v2.mp4)

A freelancer checks a client's message against the original words. The client corrects details, asks questions and picks an option on a phone. Only the freelancer can approve proposed edits. Only the client can sign off. Use made-up data only.

## Run on Windows

Use Node 22.18+ or 24 and npm. From the client-portal checkout run these PowerShell commands.

    npm ci
    npm run cf-typegen
    npx wrangler d1 migrations apply briefready-v2 --local
    npm run dev

Open http://localhost:3000. Sample result works without Gemini. For real analysis, create a private .dev.vars file with the GEMINI_API_KEY variable using your editor. Keep it out of Git. Restart the dev server. Use the same hostname for both windows.

    npx playwright install chromium
    npx tsc --noEmit
    npm run build
    npm test
    npm run test:e2e

Use the local migration before browser tests. Playwright starts preview on port 4187. To test the deployed app with real Gemini, use synthetic data and run in a new PowerShell session.

    $env:LIVE_URL='https://briefready-v2.briefready-studio-4187.workers.dev'
    $env:REAL_AI='1'
    npm run test:e2e -- tests/portal.spec.ts

Set BACKUP_DEMO to 1 and filter with -g 'sign off' for paced desktop and phone recordings. Keep raw browser artifacts private. The included side-by-side recording uses a temporary test project that was deleted after the run.

## How to work

1. At / paste a message. Inspect quotes, correct labels and check unused sentences. Review question order and edit what each suggestion includes and excludes. “Suggestion, not yet chosen” means the client still decides.
2. Prepare the draft. Copy the client link or show its QR code. WhatsApp and email open drafts you send yourself. Save your private link separately. For an external reply use Paste reply manually and check the proposed edits.
3. The phone shows one question at a time. Clients can ask for help without submitting a decision. They can return, revise answers, pick neither or report a mistake in the final brief.
4. Refresh to see a reply. Review old and new values, author and date. Approve, reject or ask again. A vague reply needs a more precise answer. Unresolved items stay “To be confirmed”. Send for final confirmation, then copy the signed brief and checklist. The project retains a dated decision history.

## Choices and limits

We use a shared D1 row per project so two devices see the same revision. Polling keeps the demo simple. A conditional update checks the revision, expiry and enabled state. An old approval gets a conflict response, so refresh before reviewing again. Zod checks request shapes. Bound SQL parameters, request limits, rate limits and text rendering protect the workflow.

The Worker generates two independent 32-byte random keys. D1 stores SHA-256 hashes for lookup. /c/ opens only client fields and /f/ opens the private workspace. The browser keeps recoverable links in IndexedDB and uses localStorage for unsent drafts. Clearing browser data can lose the private link. Anyone holding a link can use its role. Keep it out of screenshots, chat logs and shared browser history. Links expire after 14 days. Disable cuts access. Delete removes the project row. Expired rows can be cleared on later creation, so expiry is not a promise of immediate erasure.

Cloudflare stores project text and decisions on the server. Phone and email masking applies before sending text to Gemini. Other identifying details may remain. Model output can miss facts. We verify quotes, numbers and important words, handle uncertainty locally and require human approval. There is no identity check behind a link. Use synthetic examples only.

## Deployment

The v2 Worker and D1 database use the name briefready-v2. The DB binding in wrangler.jsonc points to the v2 database. For a separate account create a free D1 database and set your own database ID. Sign in with Wrangler and provision GEMINI_API_KEY through the encrypted Worker secret prompt. Never put its value in the config.

    npx wrangler d1 migrations apply briefready-v2 --remote
    npm run build
    npx wrangler deploy --name briefready-v2 --keep-vars

## Where to look

- src/routes and src/components hold the original editor and both project screens.
- src/logic checks evidence, missing details, question priority and manual replies.
- src/portal contains validation, shared types and project decisions.
- src/server handles Gemini, role checks and D1. migrations creates the table.
- tests holds Playwright scenarios. Unit tests sit beside the code.
- evaluation/run.mjs checks 20 synthetic messages. Set BRIEFREADY_EVAL to v2 and run node --env-file=.dev.vars evaluation/run.mjs locally. Results are cached under evaluation/results/v2. Run node evaluation/audit.mjs for the stricter evidence check. Use LIVE_URL with node evaluation/questions.mjs for five business examples.
- PLAN.md records the baseline and release checks. PROMPT_CLIENT.md contains the requirements.

The 20 examples have AI-drafted expectations awaiting independent review. The initial v2 run found 48 of 50 target phrases. No invalid evidence was found among 45 Confirmed items. Phrase coverage cannot measure every interpretation.
