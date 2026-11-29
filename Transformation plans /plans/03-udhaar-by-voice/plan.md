# 03: Udhaar by voice

| Field | Value |
| --- | --- |
| Rank | 3 of 10 |
| Wave | 1 (Standing ovation) |
| Size | M |
| Depends on | 01 |
| Status | Not started |

Read `00-AGENT-GUIDE.md` before you start this plan.

## The one thing (DOTADIW)

Track what each customer owes.

## Why it earns applause

Udhaar is the biggest daily problem of a kirana owner. The judges see the owner ask a question and hear the correct balance.

## Demo moment

1. The owner says: "Ramesh ko 2 kilo chawal udhaar." The bill is saved on the account of Ramesh.
2. The owner says: "Ramesh ka kitna baaki?" The app says the balance. A card shows the last 5 entries.
3. The owner says: "Ramesh ne 200 diye." The app saves the payment and says the new balance.

## Voice examples

- "Ramesh ko 2 kilo chawal udhaar"
- "Ramesh ka kitna baaki?"
- "Ramesh ne 200 diye"
- "Lakshmi ne UPI se 100 bheja"
- "Naya customer Sita, phone 9876543210"

## Scope

### In scope

- Add the customers table with name, phone and opening balance.
- Add the payment mode udhaar to billing. Require a customer for it.
- Match customer names with Fuse.js. Ask by voice when two names match.
- Add the intents receive_payment, get_balance and add_customer.
- Compute the balance with a query: opening balance plus udhaar sales minus payments.
- Build the CustomerCard with the balance and the last 5 entries.
- Build the CustomerList screen with all balances.
- Seed 8 customers with opening balances.

### Out of scope

- Credit limits.
- Ageing and statements.
- A payment against one bill.
- Reminders (plan 05).

## Data and API

- Migration 003: tables customers and payments. Add customer_id to sales.
- Routes: POST /api/payments, GET /api/customers, POST /api/customers, GET /api/customers/:id/ledger.
- The app never stores the balance as a field.

## Voice and safety policy

Policy: `confirm`

- This action changes money or stock.
- Read the result aloud. Wait for the user to say yes or to tap Confirm.
- Do not write data before the user confirms.
- Make undo available for 60 seconds, if the plan says so.

## Plan

1. Add migration 003 and the seed for 8 customers.
2. Update the intent create_sale. Add the customer field. Require it for udhaar.
3. Write the customer matcher. Ask by voice when two names match.
4. Write the intent receive_payment and its handler.
5. Write the balance query and the ledger route.
6. Write the intents get_balance and add_customer.
7. Build the CustomerCard and the CustomerList screen.
8. Write the tests in the table below.

## Test cases

Each row must pass.

| Voice input or state | Expected result |
| --- | --- |
| "Ramesh ko 2 kilo chawal udhaar" | A sale is saved for Ramesh. Payment mode is udhaar. The balance goes up by the bill total. |
| "2 kilo chawal udhaar" (no name) | The app asks: kisko udhaar? |
| "Ramesh ne 200 diye" | A payment of 200 rupees is saved. The balance goes down by 200. |
| "Ramesh ka kitna baaki?" | The app says the balance. The card shows up to 5 entries. |
| "Ramesh ne 1000 diye" when the balance is 340 | The app warns that the payment is more than the balance. It asks the user. |
| "Ram ka kitna baaki?" when Ramesh and Ramu exist | The app asks: Ramesh ya Ramu? |
| "Naya customer Sita" | The app asks to confirm. Then it adds Sita. |

## Failure fallback

- If the name is not clear after 2 questions, show the customer list. Let the user tap a name.

## Performance target

- The balance answer starts in less than 2 seconds.

## Completion checklist

Mark each item only after you test it.

### Feature checks

- [ ] The balance equals a hand calculation for 5 test customers.
- [ ] An udhaar sale without a customer cannot save.
- [ ] A sale and a payment each save in one transaction.
- [ ] Two customers with the same name cause a question.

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
