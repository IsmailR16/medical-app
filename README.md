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

## Test a Swedish voice interview

Use the existing Clerk, Supabase and OpenAI configuration. Run `npm run dev`, sign in on localhost and open an active case. Choose **Prata med patienten**, select **Starta röstsamtal** and allow microphone access. Use headphones to reduce echo and discuss only fictional information.

Voice interviews use `gpt-live-1.1` over WebRTC. The server selects a voice for the speaker and sends Swedish role instructions and prior conversation history. The model speaks directly, so a reply can still stray from the case. Live calls incur OpenAI usage charges.

Choose **Avsluta röstsamtal** to review the transcript. Uncheck any lines that were misheard or never played and select **Spara röstintervju**. The saved lines appear in the case history and are included when you submit your written assessment. An unfinished review can be recovered in the same browser tab. Each call ends after ten minutes in the interview UI. The pilot allows ten connection attempts per user per UTC day.

Local development enables voice for signed-in accounts. On a hosted build, set the server environment variable `VOICE_PILOT_USER_IDS` to a comma-separated list of the testers’ Clerk user IDs. Use HTTPS on a hosted site. A project API key stays on the server. No database migration or audio storage is required.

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
