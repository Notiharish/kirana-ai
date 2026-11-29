# 06: Stock list and voice restock

| Field | Value |
| --- | --- |
| Rank | 6 of 10 |
| Wave | 2 (Support) |
| Size | M |
| Depends on | 01 |
| Status | Not started |

Read `00-AGENT-GUIDE.md` before you start this plan.

## The one thing (DOTADIW)

Know what is on the shelf.

## Why it is in the plan

Bills and answers are only correct when the products and the stock are correct. This plan keeps the catalog and the stock true.

## Voice examples

- "10 packet Maggi aaye"
- "Chawal 50 kilo aaya, khareed 48 rupaye kilo"
- "Horlicks 5 aaya"

## Scope

### In scope

- Build a Stock screen with search and a low-stock filter.
- Mark items in red when the stock is below the threshold.
- Build an Add product form: name, unit, buy price, sell price, aliases and threshold.
- Add the intent receive_stock with product, quantity and an optional new buy price.
- Save each change as a stock movement with the reason restock.

### Out of scope

- Suppliers and payables.
- Expiry dates and batches.
- Barcode scan.
- CSV import.
- Stocktake.

## Data and API

- Routes: POST /api/products, PATCH /api/products/:id, POST /api/stock/receive.
- Uses the tables of plan 01. No new table.

## Voice and safety policy

Policy: `confirm`

- This action changes money or stock.
- Read the result aloud. Wait for the user to say yes or to tap Confirm.
- Do not write data before the user confirms.
- Make undo available for 60 seconds, if the plan says so.

## Plan

1. Write the product routes with validation.
2. Build the Add product form.
3. Build the Stock screen with search and the low-stock filter.
4. Write the intent receive_stock and its handler in one transaction.
5. Offer to add the product when the name is not found.
6. Write the tests in the table below.

## Test cases

Each row must pass.

| Voice input or state | Expected result |
| --- | --- |
| "10 packet Maggi aaye" | The stock goes up by 10 pieces. One stock movement is saved. |
| "Chawal 50 kilo aaya, khareed 48 rupaye kilo" | The stock goes up by 50 kg. The buy price is 48 rupees per kg. |
| "Horlicks 5 aaya" when Horlicks is not in the catalog | The app offers to add the product first. |
| "5 litre Maggi" | The app asks because the unit does not match. |
| A product below its threshold | The row shows in red. The low-stock filter lists it. |

## Failure fallback

- If voice fails, the Add stock button opens a form with the same fields.

## Performance target

- The stock list loads in less than 1 second for 500 products.

## Completion checklist

Mark each item only after you test it.

### Feature checks

- [ ] The stock after a restock equals the old stock plus the received quantity.
- [ ] A new buy price changes the profit of future sales only.
- [ ] A duplicate product name is refused.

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
