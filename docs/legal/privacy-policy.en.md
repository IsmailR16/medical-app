# Privacy Policy — Diagnostika

**Last updated:** 2026-05-07
**Version:** 1.0

This policy describes how Diagnostika processes your personal data when you use our service. We want it to be easy to understand — if anything is unclear, email us at privacy@diagnostika.se.

---

## 1. Who is responsible?

**[Company name]** is the data controller for the processing of your personal data within Diagnostika.

- **Reg. no.:** [TBD]
- **Address:** [TBD]
- **Privacy contact:** privacy@diagnostika.se

> *The company is being registered ahead of public launch. Until then, questions are handled directly by the founders.*

---

## 2. What is Diagnostika?

Diagnostika is an educational service that helps medical students practice history-taking, clinical reasoning, and decision-making through conversations with AI patients in fictional, AI-generated patient cases. The service is designed for **independent training and practice** and provides practice feedback based on OSCE-like criteria.

Diagnostika **is not** a medical device, a clinical decision-support tool, or a source of medical advice. The service must not be used to make decisions about real patients, for formal examination, course assessment, or as a substitute for clinical supervision.

---

## 3. What data we collect

### 3.1 When you create an account
- Name, email address, and avatar (from Clerk, our login service)
- The time you accepted the Terms of Service and this policy

### 3.2 When you use the service
- Which patient cases you have started, completed, and received feedback on
- The content of your chat conversations with the AI patient
- If you choose a voice interview, microphone audio goes directly to OpenAI in real time. Diagnostika does not store an audio recording. A transcript draft is kept temporarily in your browser tab. Lines you choose to save are added to your case history for feedback.
- Your submitted primary diagnosis, differential diagnoses, management plan, and reasoning
- Which investigations you ordered during a session
- The feedback (score, grade, summary) generated after submission

### 3.3 When you pay
- Stripe identifiers (customer ID, subscription ID), current plan, and subscription status
- **We never store actual payment card details** — that is handled solely by Stripe.

### 3.4 Technical
- IP address and browser information (stored temporarily by our hosting provider Vercel for security and troubleshooting)

### 3.5 What we do **not** collect
- We currently use no analytics tools (Google Analytics, PostHog, or similar)
- We use no marketing cookies
- We do not track you across other websites

---

## 4. Why we process the data and our legal basis

| Purpose | Which data | Legal basis |
|---|---|---|
| Providing the service (account, sessions, feedback) | Account data, session data, chat, evaluations | **Contract** — to fulfill the user agreement |
| Managing payment and subscription | Stripe IDs, plan, payment status | **Contract** + **legal obligation** (Swedish Bookkeeping Act) |
| Security and troubleshooting | Technical logs | **Legitimate interest** — to protect the service |
| Marketing emails (if you opted in) | Email + consent | **Consent** — can be withdrawn at any time |

We do **not** use your chats or submissions to train AI models. If we were ever to want to, your explicit consent would be required first.

---

## 5. Special note on chat content

Diagnostika is intended only for **fictional** patient cases. Despite our warnings within the service, a user may accidentally enter information relating to real people. We therefore treat chat content **internally as potentially sensitive data** and apply enhanced safeguards:

- Access occurs only via encrypted server connections
- No internal staff have unnecessary access to individual chats
- You can delete individual sessions or your entire account at any time

You **must not** enter:
- Names, national ID numbers, or other identifying information about real people
- Information from real medical records or patients
- Health information about yourself or relatives

Doing so breaches our Terms of Service and may result in account suspension.

---

## 6. Who has access to your data

To deliver the service, we use the following data processors (sub-processors):

| Provider | Function | Region |
|---|---|---|
| **Clerk** | Login and account management | USA (with EU data residency) |
| **Supabase** | Database and storage | EU (Stockholm) |
| **OpenAI** | AI patient and feedback (via API) | USA |
| **Stripe** | Payments and subscriptions | USA + EU |
| **Vercel** | Hosting and operations | USA + EU edge |

We have data processing agreements (DPAs) with all providers, ensuring they process data in accordance with GDPR.

Under the terms and settings we use for OpenAI's API, **customer data is not used to train OpenAI's models.**

---

## 7. Transfers outside the EU/EEA

Since several of our providers are US-based, personal data is transferred to third countries. This occurs with safeguards under Article 46 GDPR — primarily **Standard Contractual Clauses (SCCs)** in the processing agreements.

---

## 8. How long we retain data

| Data type | Retention period |
|---|---|
| Account | Until you delete your account, or after **24 months of inactivity** (you receive a warning email before deletion) |
| Sessions, chats, feedback | Linked to the account — deleted when the account or individual session is deleted |
| Payment history (at Stripe) | **7 years** — required under the Swedish Bookkeeping Act, cannot be deleted earlier |
| Technical logs | 30–90 days (auto-rotation at Vercel) |
| Consent logs (that you accepted the terms) | Until the account is deleted |

> **Important:** If you delete your account, all your chats, sessions, and feedback are deleted. However, your payments remain with Stripe for up to 7 years under Swedish bookkeeping law — a legal requirement we cannot bypass.

---

## 9. Your rights

Under GDPR, you have the right to:

- **Access** your personal data (Article 15)
- **Rectify** inaccurate data (Article 16)
- **Be forgotten** ("the right to erasure") (Article 17)
- **Restrict** processing (Article 18)
- **Receive your data** in a machine-readable format (Article 20)
- **Object** to processing based on legitimate interest (Article 21)
- **Withdraw consent** for marketing emails or other consent-based processing

### How to exercise your rights

- **Delete an individual session:** click the trash-can icon in the `/sessions` list
- **Delete your entire account:** under `/settings` → "Delete my account" (requires confirmation)
- **Export my data:** email privacy@diagnostika.se and you'll receive your data in JSON format within 30 days
- **Other questions and requests:** privacy@diagnostika.se

We respond to requests within **30 days** (in complex cases, a response may take up to 90 days under Article 12.3 — you will be informed if so).

### Complaints to a supervisory authority

You have the right to file a complaint with the **Swedish Authority for Privacy Protection (Integritetsskyddsmyndigheten, IMY)** if you believe we are processing your data in violation of GDPR.
- Website: [imy.se](https://imy.se)
- Phone: +46 8-657 61 00
- Email: imy@imy.se

---

## 10. AI and automated decisions

Diagnostika uses AI in two ways:
1. **The AI patient** in the chat is generated by a language model (OpenAI GPT)
2. **Feedback and scores** after a submission are calculated using the same type of model

The feedback you receive is **training feedback only** and does not constitute an automated decision within the meaning of Article 22 GDPR. The score does not affect your employment, admission, grades, or other rights.

We recommend that you **do not** rely on AI feedback for formal assessment.

---

## 11. Security

We take technical and organizational measures to protect your data:
- All traffic is encrypted (HTTPS/TLS)
- The database is located in the EU and protected by Row-Level Security (RLS) — you can only see your own data
- Only the server has access to our database, via a service key that is never exposed in the browser
- Limited internal access — only platform administrators have access, and only for support or troubleshooting

If a personal data breach occurs, we report it to IMY within 72 hours and inform you if there is a high risk to your rights (Articles 33–34 GDPR).

---

## 12. Cookies

Diagnostika currently uses **only technically necessary cookies** — mainly session cookies for login (managed by Clerk).

We do **not** use:
- Marketing cookies
- Analytics cookies
- Third-party tracking cookies

If we introduce analytics or other non-essential cookies in the future, you will be asked to consent first via a cookie banner.

---

## 13. Changes to this policy

We may update this policy — e.g. if we change providers, add features, or if legislation changes.

For **material** changes:
- You will be notified by email
- You will be asked to accept the new version at your next login

Minor editorial changes (spelling, clarifications) are made without separate notice — but the "Last updated" date above is always changed.

---

## 14. Contact

Questions about this policy or how we handle your data:

**privacy@diagnostika.se**

---

## Versions

| Version | Date | Summary |
|---|---|---|
| 1.0 | 2026-05-07 | First version ahead of beta launch |
