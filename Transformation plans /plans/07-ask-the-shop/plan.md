# 07: Ask the shop

| Field | Value |
| --- | --- |
| Rank | 7 of 10 |
| Wave | 2 (Support) |
| Size | S |
| Depends on | 01 |
| Status | Not started |

Read `00-AGENT-GUIDE.md` before you start this plan.

## The one thing (DOTADIW)

Answer questions about price and stock.

## Why it is in the plan

The owner gets a fast answer at the counter without a search. This feature is cheap and makes the app feel alive.

## Voice examples

- "Maggi ka rate?"
- "Tel kitna bacha?"
- "Kya khatam ho raha hai?"

## Scope

### In scope

- Add the intents get_price, get_stock and list_low_stock.
- Say the answer aloud. Show a ProductCard.
- Say the stock in a unit that people use, for example 3 bottles.
- Ask a question when two products match.

### Out of scope

- Price history.
- Margin and supplier data.

## Data and API

- Route: GET /api/products/:id/summary.
- No new table.

## Voice and safety policy

Policy: `read`

- This action only reads data.
- Say the answer aloud. Show the same data on a card.
- No confirm step is necessary.
- Do not change any data.

## Plan

1. Write the three Zod schemas.
2. Write the handlers. Use the matcher of plan 01.
3. Build the ProductCard.
4. Write the spoken answer templates.
5. Write the tests in the table below.

## Test cases

Each row must pass.

| Voice input or state | Expected result |
| --- | --- |
| "Maggi ka rate?" | The app says the selling price and the unit. |
| "Tel kitna bacha?" when two oils exist | The app asks which oil. |
| "Tel kitna bacha?" | The app says the stock and shows the card. |
| "Kya khatam ho raha hai?" | The app lists the items below their threshold. |
| "Kya khatam ho raha hai?" when no item is low | The app says all items are in stock. |

## Failure fallback

- If speech output fails, show the answer text on screen.

## Performance target

- The answer starts in less than 2 seconds.

## Completion checklist

Mark each item only after you test it.

### Feature checks

- [ ] The answers equal the database values.
- [ ] The app does not change any data.

### Standard checks

- [ ] The voice path works for every voice example in this plan.
- [ ] The text box or a touch control gives the same result with the same handler.
- [ ] Each new route is behind requireAuth.
- [ ] Money values are integer paise. The code does not use floating-point math for money.
- [ ] Lint, type check and all tests pass. No existing test fails.

## Done when

- All items in the checklist are marked.
- Every row of the test table passes.
- You add a short note to the pull request. The note lists the files that you changed.
- You change the Status field to Done.
