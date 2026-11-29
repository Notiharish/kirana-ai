# 09: Cancel or return by voice

| Field | Value |
| --- | --- |
| Rank | 9 of 10 |
| Wave | 2 (Support) |
| Size | M |
| Depends on | 01, 03, 04 |
| Status | Not started |

Read `00-AGENT-GUIDE.md` before you start this plan.

## The one thing (DOTADIW)

Reverse a mistake.

## Why it is in the plan

Every owner makes mistakes at the counter. A safe spoken cancel makes the app trusted.

## Voice examples

- "Last bill cancel"
- "Ek Parle-G wapas"
- "Ramesh ka last bill cancel"

## Scope

### In scope

- Add the intents void_sale and return_items.
- Work only on bills from today.
- Show the bill and a red warning before the confirm.
- Reverse the stock.
- Reduce the balance of the customer for an udhaar bill.
- Keep the original sale. Mark it voided or partly returned.
- Make the daily summary and the ledger subtract returns.

### Out of scope

- Older bills.
- Refund records for cash and UPI.
- A PIN gate.

## Data and API

- Migration 009: table returns. Add the column status to sales.
- Routes: POST /api/sales/:id/void, POST /api/sales/:id/return.

## Voice and safety policy

Policy: `confirm`

- This action changes money or stock.
- Read the result aloud. Wait for the user to say yes or to tap Confirm.
- Do not write data before the user confirms.
- Make undo available for 60 seconds, if the plan says so.

## Plan

1. Add migration 009.
2. Write the Zod schemas for the two intents.
3. Write the handler. Check that the return quantity is not above the sold quantity.
4. Reverse the stock and the balance in one transaction.
5. Build the ReturnDialog with the red warning.
6. Change the summary and the ledger queries to subtract returns.
7. Write the tests in the table below.

## Test cases

Each row must pass.

| Voice input or state | Expected result |
| --- | --- |
| "Last bill cancel" | The last bill of today shows with a warning. After confirm, the stock goes back up. |
| "Ek Parle-G wapas" | One Parle-G returns. The total of the bill goes down by one price. |
| "Ramesh ka last bill cancel" for an udhaar bill | The balance of Ramesh goes down by the bill total. |
| A return of 5 when 3 were sold | The app refuses. |
| A bill from yesterday | The app says it works on today bills only. |

## Failure fallback

- If voice fails, a Cancel button on each bill of today opens the same dialog.

## Performance target

- The reversal takes less than 1 second after the confirm.

## Completion checklist

Mark each item only after you test it.

### Feature checks

- [ ] The stock after a void equals the stock before the sale.
- [ ] A voided bill stays in the database with its status.
- [ ] The daily summary shows net sales.
- [ ] A return cannot exceed the sold quantity.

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
