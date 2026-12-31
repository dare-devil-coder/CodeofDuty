# BriefReady

Turn a made-up client message into two editable website options. Check the client's own words, preview a reply, then approve and copy a brief and checklist.

## Run on Windows

Use Node 24, npm, Git and PowerShell. From the repository root:

```powershell
npm ci
Copy-Item .dev.vars.example .dev.vars # First setup only. Add your private Gemini key in .dev.vars.
npx playwright install chromium
npm run dev
# Stop the server with Ctrl+C before running checks.
npm test
npm run build
npm run test:e2e
```

Open the address printed by Vite. **Sample result** runs the bakery example without a key, including the reply in DEMO.md. It recognises the sample date and simple A/B choices. Use the real service for other messages.

If your key is already in your private shell environment, you can also create the local Worker file this way.

```powershell
if (!$env:GEMINI_API_KEY) { throw 'Set GEMINI_API_KEY in your private environment first.' }
Set-Content -Path .dev.vars -Value ('GEMINI_API_KEY=' + $env:GEMINI_API_KEY)
```

Restart development after changing secrets. For an optional model override set GEMINI_MODEL in the server environment. The default is gemini-3.1-flash-lite. A model-not-found response selects gemini-3.5-flash-lite on retry. Use only free-tier access.

## What happens

1. Paste a message or load the offline sample. The original remains visible.
2. Gemini returns typed data. Code compares quotes with masked input, checks words and numbers, and looks for uncertainty in the relevant clause.
3. Review eight categories. Missing categories get questions. Corrections show the editor label and keep only existing evidence. Changing a label invalidates old proposals.
4. Edit Basic A and Fuller B. Each list uses one item per line. A suggestion needs a client choice.
5. Review the top questions and scope. Copy or open an email or WhatsApp draft. You decide when to send.
6. Paste the reply. The app looks up the saved option, checks evidence and shows old and new values. Approval applies the changes and records the UTC date. A bare B or option B needs no model call.
7. Copy the brief with a checklist. Open or conflicting details say “To be confirmed”.

TanStack Start runs React on a Cloudflare Worker. Tailwind and CSS handle layout. A single localStorage draft avoids accounts and a database. A fixed conflict rule detects one page plus a separate gallery page. A human checks the meaning because matching words alone cannot prove intent.

## Main files

- `src/routes/` holds the page, metadata, not-found view and POST /api.
- `src/components/Flow.tsx` renders seven steps and saves the browser session.
- `src/shared/types.ts` defines the draft. `src/shared/api.ts` checks input, stored drafts and model output with Zod.
- `src/logic/brief.ts` checks quotes, ranks questions, detects conflicts and merges approved changes. `sample.ts` holds the offline example and share text.
- `src/server/handler.ts` handles limits. `ai.ts` contains the prompts and Gemini adapter.
- `src/styles.css` and `public/mark.svg` provide the paper layout and logo.
- `vite.config.ts`, `wrangler.jsonc` and `package.json` configure the build, Worker and commands.
- `tests/flow.spec.ts` checks the browser. Unit tests live next to the logic. `evaluation/run.mjs` runs the saved examples.
- `DEMO.md` contains the three-minute pitch and ten-minute checks.

## Server contract

Send application/json to POST /api with one action. All requests include message. The browser keeps the unmasked original.

| Action | Extra input | Response |
| --- | --- | --- |
| analyse | None | points with ids, labels and quotes, unused sentences and conflicts |
| suggestOptions | points | options A and B with name, includes and notIncluded |
| readReply | points, options, reply | changes with pointId, oldValue, newValue and quote |

Errors return an error string. The service checks 4,000 characters per message or reply, 64,000 bytes for declared body size, and 12 requests per IP per minute within one Worker instance. The counter can reset on restart. Model calls time out at 16 seconds per attempt. Invalid output gets one retry. A 429 asks you to wait. Sample result still works offline once the page loads.

## Privacy and limits

Use **made-up data only**. Raw drafts stay in browser storage until cleared or overwritten. Clear removes the current draft. Storage can be blocked. The Worker receives your text and masks common email and telephone formats before Gemini. Masking can miss personal details. Google may use free-tier content to improve products. Copy and sharing include the text you see. Review all AI suggestions and recipients first.

The app handles English website briefs. Future work could include more conflict rules, other languages and document export. It has no sign-in or shared database.

## Checks

```powershell
npm run build
npx tsc --noEmit
npm test
npm run test:e2e
node evaluation/run.mjs
```

Playwright starts a production preview on 127.0.0.1 port 4187. Close older previews before rebuilding. For real Gemini, run the following in a new session with the private environment loaded. Leave LIVE_URL unset for a local Worker. Browser tests click sharing links with navigation cancelled, so no message is sent. They edit option B to check that changes survive.

```powershell
$env:REAL_AI='1'
$env:LIVE_URL=Read-Host 'Deployed HTTPS URL'
npm run test:e2e -- -g 'all seven' --output=artifacts/real
```

The evaluation cases are **AI-drafted, needs my review**. Each expected phrase counts once if present in the text of a non-missing point with an exact supporting quote. Results go to evaluation/results with a 12.5-second pause before each fresh request. Reruns skip saved cases. With the original 20 cases the measured score was 50/50 phrases and 0 unsupported quotes among 28 Confirmed points. This is an automated phrase check on a small sample. A person should still review the labels.

## Free Cloudflare deployment

From this folder, sign in to the intended account, verify it and publish the built Worker. Use the same private environment as above. Never put a secret into a VITE variable. The first deployment can show Sample result until the secret is set.

```powershell
npx wrangler login
npx wrangler whoami
npm run build
npx wrangler deploy --dry-run
npx wrangler deploy
if ($LASTEXITCODE -eq 0 -and $env:GEMINI_API_KEY) {
  $env:GEMINI_API_KEY | npx wrangler secret put GEMINI_API_KEY
}
```

Use the resulting workers.dev URL for the live Playwright command and the manual run. Keep .dev.vars, dist/server and all local secrets out of Git.
