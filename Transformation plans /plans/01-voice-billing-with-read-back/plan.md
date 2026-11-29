# 01: Voice billing with read-back

| Field | Value |
| --- | --- |
| Rank | 1 of 10 |
| Wave | 1 (Standing ovation) |
| Size | L |
| Depends on | None |
| Status | Not started |

Read `00-AGENT-GUIDE.md` before you start this plan.

## The one thing (DOTADIW)

Turn one spoken sentence into a saved bill.

## Why it earns applause

This is the first thing the judges see. A person speaks a messy sentence. A correct bill appears. The app reads the bill aloud, and the person confirms by voice.

## Demo moment

1. The owner holds the mic button and says: "2 kilo chawal, 1 litre tel, 3 Parle-G, cash."
2. A bill with 3 lines and a total shows in less than 3 seconds.
3. The app says: "Two kg rice, one litre oil, three Parle-G. Total 265 rupees. Confirm?"
4. The owner says: "Make the oil 2 litre." The bill and the total change.
5. The owner says: "Haan." The sale is saved. The stock goes down.

## Voice examples

- "2 kilo chawal, 1 litre tel, 3 Parle-G, cash"
- "Ek packet Maggi aur do Parle-G, UPI"
- "Make the oil 2 litre"
- "Parle-G hata do"
- "Haan"
- "Nahi, cancel"

## Scope

### In scope

- Create the React SPA with Vite and TypeScript. Add one Billing screen.
- Add a hold-to-talk mic button that uses the Web Speech API. Add a text box as fallback.
- Add the server route POST /api/intent/parse. The route calls the language model and returns text references.
- Match the text references to products with Fuse.js.
- Show an editable draft bill. Show stock warnings.
- Read the draft aloud with SpeechSynthesis. Listen for yes, no and correction commands.
- Save the sale and the stock changes in one transaction.
- Allow undo of the last bill for 60 seconds.
- Seed the 20 sample products of the current app.

### Out of scope

- Udhaar and customers (plan 03).
- Kirana number words and rupee-amount items (plan 02).
- Discounts, returns, receipts and UPI QR.
- Login screens. Use the existing login.

## Data and API

- Migration 001: tables products, sales, sale_items and stock_movements.
- Routes: POST /api/intent/parse, POST /api/sales, POST /api/sales/:id/undo, GET /api/products.
- Environment variables: LLM_API_KEY and LLM_MODEL.

## Voice and safety policy

Policy: `confirm`

- This action changes money or stock.
- Read the result aloud. Wait for the user to say yes or to tap Confirm.
- Do not write data before the user confirms.
- Make undo available for 60 seconds, if the plan says so.

## Plan

1. Create the folder web/ with Vite, React and TypeScript. Add Tailwind.
2. Add migration 001 and the seed script for 20 products. Put the alias tel on sunflower oil only.
3. Write the Zod schema for the intents create_sale and edit_draft.
4. Write POST /api/intent/parse. Send the text, the product names and the schema to the model.
5. Write the matcher. Return one match, a list of candidates or no match.
6. Build the BillDraft component with edit buttons and stock warnings.
7. Build the VoiceDock component. Connect it to the parse route.
8. Write speak() and the answer listener for yes, no, edit and cancel.
9. Write POST /api/sales in one database transaction. Use a client id.
10. Write undo. Reverse the stock. Allow it for 60 seconds.
11. Write the tests in the table below.

## Test cases

Each row must pass.

| Voice input or state | Expected result |
| --- | --- |
| "2 kilo chawal, 1 litre tel, 3 Parle-G, cash" | 3 lines. Payment is cash. The total matches the price list. |
| "ek packet Maggi aur do Parle-G, UPI" | 2 lines. Payment is UPI. |
| "do kilo chaaval ek litre tail" (noisy) | Rice 2 kg and oil 1 L. |
| "2 kilo oil" | The app asks: sunflower oil or groundnut oil? |
| "5 kilo mithai" (not in catalog) | The app says mithai is not found. It offers Skip. |
| "chawal" (no quantity) | The app asks: kitna chawal? |
| "Make the oil 2 litre" | The oil line changes to 2 L. The total changes. |
| "Parle-G hata do" | The Parle-G line is removed. |
| "100 kilo chawal" with 40 kg in stock | The app warns: only 40 kg in stock. It offers Sell anyway. |
| "Haan" | The sale is saved. The stock goes down. |
| "Nahi" | The draft is cleared. Nothing is saved. |
| Language model is off | The rule-based parser reads simple sentences. The app shows a note. |

## Failure fallback

- If the microphone is blocked, show the text box. Wispr Flow can dictate into it.
- If the model call takes more than 4 seconds, use the rule-based parser.
- If the browser has no speech output, show the read-back text on screen.

## Performance target

- The bill shows in less than 3 seconds after the user stops speaking.
- The read-back starts in less than 1 second after the bill shows.

## Completion checklist

Mark each item only after you test it.

### Feature checks

- [ ] The model response has no price and no total.
- [ ] The sale and the stock change save together or not at all.
- [ ] A repeated request with the same client id makes one sale.
- [ ] The app writes nothing before the user confirms.
- [ ] Undo reverses the stock. After 60 seconds, undo is refused.
- [ ] The sample sentence gives a total of 265 rupees with the sample prices.

### Standard checks

- [ ] The voice path works for every voice example in this plan.
- [ ] The text box or a touch control gives the same result with the same handler.
- [ ] The confirm step runs. The app writes no data before the user confirms.
- [ ] Each new route is behind requireAuth.
- [ ] Money values are integer paise. The code does not use floating-point math for money.
- [ ] Lint, type check and all tests pass. No existing test fails.

## Done when

- All items in the checklist are marked.
- Every row of the test table passes.
- You add a short note to the pull request. The note lists the files that you changed.
- You change the Status field to Done.
