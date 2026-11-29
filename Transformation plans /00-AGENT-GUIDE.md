# Agent Guide: Kirana Voice AI (Hackathon)

Read this guide before you start any `plan.md` file. All plans use these rules.

## 1. Purpose

Kirana Voice AI is a React single-page app for a kirana shop owner. The owner speaks. The app makes bills, tracks udhaar and gives a spoken summary of the day.

The plan has 10 features. Each feature has one `plan.md` file. Each plan has a scope, steps, tests and a completion checklist.

## 2. DOTADIW rule: do one thing and do it well

DOTADIW means "Do One Thing And Do It Well". Use these rules in every plan:

1. Each plan has one job. The job is in the section "The one thing".
2. Do only the work in the In scope list. Do not add other features.
3. Do not change the files of other plans, unless the plan says so.
4. Add a library only when the plan or this guide lists it.
5. Do the plans in the order of the INDEX. Do not start a plan before the plans in Depends on are done.
6. Make a small working result first. Then improve it.
7. When time is short, cut work from the end of the list. Do not cut the tests.

## 3. Hackathon limits

- The app is one shop. Do not add `shop_id` or staff roles.
- The app has no offline mode, no event log and no translated UI.
- Reuse the existing login, `requireAuth` and the routes under `/api/auth`. Do not build a new login.
- Show a visible badge when the app uses a fallback. Do not hide a fallback.

## 4. Technology

| Area | Use |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, Tailwind |
| State | React state and context. Do not add a state library. |
| Voice input | Web Speech API. A text box is the fallback. Wispr Flow can dictate into the text box. |
| Voice output | SpeechSynthesis |
| Matching | Fuse.js |
| Validation | Zod |
| QR code | One client-side QR library |
| Server | The existing Express server with SQLite (`better-sqlite3`) |
| Language model | Any chat model with JSON output. Set `LLM_API_KEY` and `LLM_MODEL` on the server. |
| Tests | Vitest |

## 5. Folder layout

```
web/src/
  voice/      VoiceDock, speech input, speak()
  intents/    schemas, handlers, read-back templates
  core/       money, normalizer, matcher
  screens/    Billing, Customers, Stock, Summary, Dues, Settings
server/
  db/         migrations, seed.js
  routes/     one file for each area
```

Keep `server.js` and `auth.js` at the root. Keep the old browser files until the React app has the same features.

## 6. Rules for all plans

1. Store money as integer paise. Do not use floating-point math for money.
2. Store quantities in grams, millilitres or pieces.
3. Protect each route with `requireAuth`.
4. Put the language model call on the server only. Do not put the API key in the browser.
5. Let the model give text references only. The model must not give a price or a total.
6. Compute all prices, totals and stock changes in your own code.
7. Write each money or stock change in one database transaction.
8. Make each write safe to repeat. Use a client id.
9. Do not store audio.
10. Each new table has one migration file in `server/db/migrations`. The file name starts with the plan number.

## 7. Voice policies

Each plan has a policy.

| Policy | Meaning | Steps |
| --- | --- | --- |
| `confirm` | The action changes money or stock. | Read the result aloud. Wait for yes or the Confirm button. Write data only after that. |
| `read` | The action only reads data. | Say the answer. Show a card. |
| `light` | The action changes no money and no stock. | Show a short message. |

## 8. Intent contract

An intent is a named type of voice command. The model returns JSON with text references only.

```json
{
  "intent": "create_sale",
  "language": "hi-en",
  "paymentMode": "cash",
  "customer": null,
  "items": [
    { "text": "chawal", "qty": 2, "unit": "kg", "qtyText": "2 kilo" },
    { "text": "Parle-G", "qty": 3, "unit": "pc", "qtyText": "3" }
  ]
}
```

Each intent has a Zod schema and a handler. The text box and the voice path call the same handler.

## 9. Standard definition of done

A plan is done when all of these are true:

- All items in the completion checklist are marked.
- Every row of the test table passes.
- The text box or a touch control gives the same result as voice.
- The lint, type check and all tests pass.
- The pull request has a list of changed files.
- The Status field in the plan says Done.

## 10. Glossary

Use these terms. Do not use other words for the same thing.

| Term | Meaning |
| --- | --- |
| Voice command | A sentence that the user speaks to the app. |
| Intent | The named type of a voice command, for example `create_sale`. |
| Handler | The function that runs an intent. |
| Read-back | The app speaks the result to the user. |
| Confirm step | The read-back and the wait for the answer of the user. |
| Draft | A bill that is not saved yet. |
| Udhaar | A sale on credit. The customer pays later. |
| Paise | The smallest money unit. 100 paise equal 1 rupee. |

## 11. When you cannot continue

Stop and ask the owner of the project when:

- A plan is not clear.
- Two plans conflict.
- A test fails and you do not know the cause after 2 tries.
- A change needs a new tool or a paid service.

Write the question in the pull request. Do not guess.
