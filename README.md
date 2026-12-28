# Diagnostika

AI-powered clinical case simulations for medical students.

> ⚠️ **This app is currently in development mode. Features may change and data may be reset.**
>
> The core application (UI, cases, and AI interactions) is available in Swedish.

**Live site:** [diagnostika.se](https://diagnostika.se)

---

## Overview

Diagnostika enables medical students to practice clinical reasoning through interactive, AI-simulated patient encounters. Users select a case, conduct a patient history, order diagnostic tests, and submit a final diagnosis. Each session concludes with an automated evaluation that highlights strengths and identifies gaps in clinical reasoning.

## Features

- **AI Patient Conversations.** Realistic, case-driven dialogue with a simulated patient.
- **Clinical Data Access.** Request vital signs, laboratory results, and imaging during the consultation.
- **Automated Evaluation.** Scoring across history-taking, clinical reasoning, and diagnostic accuracy.
- **Subscription Plans.** Free tier with limited cases; Pro tier for unlimited access.

## Written patient interviews

The server uses `gpt-6-luna` by default for written patient replies with reasoning disabled. The app uses the existing `OPENAI_API_KEY`. No new setting or database migration is required. Grading still uses `gpt-5.4-mini` and voice uses `gpt-live-1.1`.

To try a different text model, set `OPENAI_INTERVIEW_MODEL` on the server and redeploy. Supported values are `gpt-6-luna`, `gpt-5.4-mini` and, for temporary comparison, `gpt-4.1-mini` until its [scheduled shutdown on January 14, 2027](https://developers.openai.com/api/docs/deprecations). Remove the override to restore Luna. Unknown model names are rejected before a request is sent.

Use Node 24 to review six fictional Swedish interview questions. The preview makes no API calls. The two live commands incur OpenAI charges and print the model replies, latency and estimated price locally without reading or writing Supabase.

```sh
node tests/eval-patient.mjs
node --env-file=.env.local tests/eval-patient.mjs --live
node --env-file=.env.local tests/eval-patient.mjs --live --compare
```

Compare each answer with its Swedish review criterion. The last command also runs GPT-4.1 mini on identical histories while it remains available.

## Test a Swedish voice interview

Use Node 24, the existing Clerk, Supabase and OpenAI configuration, and a development database with migrations [012](supabase/migrations/012_ai_usage_logs.sql) and [013](supabase/migrations/013_voice_control.sql). Run `npm run dev:voice` to launch Next.js and the local worker together with a temporary secret. Use a separate development database when a hosted worker is already running. Sign in on localhost, open an active case, choose **Prata med patienten**, select **Starta röstsamtal** and allow microphone access. Use headphones and discuss only fictional information.

Voice interviews use `gpt-live-1.1` over WebRTC. The server selects a voice for the speaker and sends Swedish role instructions and prior conversation history. The model speaks directly, so a reply can still stray from the case. Live calls incur OpenAI usage charges.

Choose **Avsluta röstsamtal** to review the transcript. Uncheck any lines that were misheard or never played and select **Spara röstintervju**. The saved lines appear in the case history and are included when you submit your written assessment. An unfinished review can be recovered in the same browser tab. The server allows one call per student, ten starts per UTC day and up to ten minutes per call. After 60 seconds without a student transcript the UI warns the student. The server requests closure at 90 seconds of inactivity.

Local development enables voice for signed-in accounts. On a hosted build, set the server environment variable `VOICE_PILOT_USER_IDS` to a comma-separated list of the testers’ Clerk user IDs. Use HTTPS on a hosted site. The project API key stays on the server. The app does not save audio.

### Deploy server-controlled voice

1. Apply migration 013 after 012. For an empty Supabase project use the full schema once instead. Wait for old calls to finish before switching versions.
2. Deploy **one always-on worker per Supabase database** using Node 24. Use `npm ci` and `npm run voice:worker`, or build `docker build -f voice-worker/Dockerfile .` from the repository root. Enable automatic restart and disable sleeping. The default port is 8787, overridden by `PORT`. Publish it through HTTPS with a health check on `/health`. The app can remain on Vercel.
3. Give the worker the same `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `OPENAI_API_KEY` as the app. Generate a random secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and set `VOICE_WORKER_SECRET` on both servers. Keep it private. Set `VOICE_WORKER_URL` on the app to the worker's HTTPS origin. The app authenticates both the readiness check and attachment. The public health check only indicates the HTTP server is up.
4. Configure the pilot IDs and limits on the Next.js server, then deploy the app. Set limits consistently across deployments sharing the database. Test an allowlisted case, a duplicate tab, a muted microphone and a manual stop. Verify the session breakdown on the admin costs page.

| Next.js server variable | Default | Scope |
|---|---:|---|
| `VOICE_MONTHLY_MINUTES` | 30 | Per student across all cases |
| `VOICE_MONTHLY_BUDGET_SEK` | 500 | Total estimated voice spend across all students |
| `AI_COST_SEK_PER_USD` | 10 | Planning exchange rate for new requests |

Voice allocations use UTC calendar months. Setting either voice limit to zero disables new calls. Each start reserves the smaller of ten minutes, the student's remaining allowance and what the voice budget can cover at the active rate. Less than 15 seconds remaining prevents a new start. Measured closure releases unused time and budget. A lost final receipt leaves the full reservation in place for the month. Timeouts before binding reserve the startup minimum. Stored voice usage from before migration 013 counts toward the current month.

The worker attaches an [OpenAI sideband connection](https://developers.openai.com/api/docs/guides/voice-server-controls?api=live) before the app returns the WebRTC answer. The browser can send only the close command. The worker discards reflected audio, checks short transcript fragments in memory and sends fixed Swedish guidance on recognized role breaks. It cannot retract speech or catch every deviation. The worker records provider usage roughly every ten seconds and at closure, even when the student discards the transcript.

If the worker is unavailable, new voice calls are blocked and text is still available. Startup and ten-second recovery scans resume open calls with their original deadlines. A worker or provider outage can delay hangup, so app limits cannot guarantee a maximum OpenAI invoice. A delayed or missing final event can also make the budget used for admission differ from the cost dashboard. Inspect `voice_calls` for holds and `close_reason` when troubleshooting. Do not log request bodies, audio or transcripts.

### Case and speech settings

The speaker defaults to the patient. The app also recognizes common Swedish parent introductions and caregiver descriptions. To remove ambiguity, add a `speaker` object to the case's `simulation` block. Use `known_facts` for information the speaker actually knows. Leave out unknown information. Keep hidden diagnoses, grading criteria and test results separate.

```json
{
  "speaker": { "role": "mother", "age": 37, "style": "Orolig men talar lugnt om sitt barn." },
  "known_facts": { "hosta_sedan": "i går kväll", "feber": false }
}
```

Allowed roles are `patient`, `mother`, `father` and `caregiver`. The optional voice override `speaker.gender` accepts `male`, `female` or `neutral`. Verify the opening line fits the selected speaker.

### Pilot checks

Run `node --experimental-transform-types --test tests/voice.test.mjs` with Node 23.9 or 24 for offline checks. Before expanding the pilot, check adult voices and a parent speaking for a child. Repeat a question, suggest an incorrect symptom, ask to switch languages, ask an unrelated trivia question and interrupt a reply. Compare the answers with the case and listen for changes in negation, dose or timing. Record response delay and any role or language errors without storing audio.

## Track AI costs

Luna estimates use [standard pricing](https://developers.openai.com/api/docs/models/gpt-6-luna) and switch tiers above 272,000 prompt tokens, including cache hits. The ledger records cache reads separately and includes the default cache-write surcharge in the effective rate for the remaining input. It does not store a separate write count. Existing rows keep their historical prices.

Set `ADMIN_USER_IDS` to the authorized Clerk user IDs. Open **AI-kostnader** at `/admin/costs` for text, voice and grading costs by session, case or student. Select a session and expand **AI-kostnad för hela sessionen** for the lifetime breakdown. Dates use UTC. `AI_MONTHLY_BUDGET_SEK` adds an optional overall spending indicator. The separate `VOICE_MONTHLY_BUDGET_SEK` controls new voice calls only.

Compare USD estimates to the provider invoice. Update [the rate table and version](lib/costs/pricing.ts) when [OpenAI prices](https://developers.openai.com/api/docs/pricing) or models change. Missing usage is flagged and excluded from totals. Check the server logs for `AI usage write failed`. No historical costs are inferred from old transcripts.

Run `node --experimental-transform-types --test tests/*.test.mjs` for offline tests. Run [the cost checks](tests/ai-usage.sql) and [the voice limit checks](tests/voice-control.sql) on an isolated test database after applying the schema. They cover permissions, pricing, pagination, quota settlement and account deletion.

## Test Payments

Stripe is configured in **test mode**. To trial a Pro subscription, use the following card details:

| Field       | Value                    |
|-------------|--------------------------|
| Card number | `4242 4242 4242 4242`    |
| Expiry      | Any future date          |
| CVC         | Any 3 digits             |

## Tech Stack

| Layer            | Technology                                   |
|------------------|----------------------------------------------|
| Framework        | Next.js (App Router), React 19, TypeScript   |
| Styling          | Tailwind CSS, shadcn/ui                      |
| Authentication   | Clerk                                        |
| Database         | Supabase (PostgreSQL)                        |
| AI Engine        | OpenAI                                       |
| Payments         | Stripe                                       |
| Hosting          | Vercel                                       |
