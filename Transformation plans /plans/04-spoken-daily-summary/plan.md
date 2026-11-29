# 04: Spoken daily summary

| Field | Value |
| --- | --- |
| Rank | 4 of 10 |
| Wave | 1 (Standing ovation) |
| Size | S |
| Depends on | 01, 03 |
| Status | Not started |

Read `00-AGENT-GUIDE.md` before you start this plan.

## The one thing (DOTADIW)

Say the numbers of today.

## Why it earns applause

The owner hears the whole day in 15 seconds. The judges hear one clear spoken report and see a clean card.

## Demo moment

1. The owner says: "Aaj ka hisaab batao."
2. A card shows bills, sales, profit, the cash, UPI and udhaar split, the top 3 items and the total udhaar.
3. The app speaks the summary in less than 20 seconds.
4. The owner taps the eye icon. The card and the speech now hide the profit.

## Voice examples

- "Aaj ka hisaab batao"
- "Kal ka hisaab"
- "Total kitna udhaar baaki hai?"

## Scope

### In scope

- Add the intent daily_summary with a date: today or yesterday.
- Compute bills, sales, gross profit, the payment split and the top 3 items.
- Show the total udhaar outstanding.
- Build the SummaryCard with a split bar.
- Write a spoken template that takes less than 20 seconds.
- Add a switch that hides profit on the card and in speech.
- Use the India Standard Time day.

### Out of scope

- Weekly and monthly reports.
- Charts over many days.
- Export.
- Expenses. Plan 08 adds them.

## Data and API

- Route: GET /api/reports/daily?date=.
- No new table.

## Voice and safety policy

Policy: `read`

- This action only reads data.
- Say the answer aloud. Show the same data on a card.
- No confirm step is necessary.
- Do not change any data.

## Plan

1. Write the SQL for the daily totals in India Standard Time.
2. Write the route GET /api/reports/daily.
3. Write the intent daily_summary with its date field.
4. Build the SummaryCard and the split bar.
5. Write the spoken template.
6. Add the hide-profit switch. Store it in the browser.
7. Write the tests in the table below.

## Test cases

Each row must pass.

| Voice input or state | Expected result |
| --- | --- |
| "Aaj ka hisaab batao" with 3 test sales | The totals equal the hand sum. |
| "Kal ka hisaab" | The totals are for yesterday in India Standard Time. |
| "Aaj ka hisaab batao" with no sales | The app says there is no bill yet today. |
| Profit switch is off | The card and the speech do not show profit. |
| A sale at 11:50 PM India Standard Time | The sale counts for that day, not for the next day. |

## Failure fallback

- If speech output fails, show the same text on the card.

## Performance target

- The card shows in less than 1 second.
- The speech takes less than 20 seconds.

## Completion checklist

Mark each item only after you test it.

### Feature checks

- [ ] The totals equal the sum of the sales table.
- [ ] Cash plus UPI plus udhaar equals the total sales.
- [ ] The app never speaks the profit when the switch hides it.
- [ ] The screen works when there is no data.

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
