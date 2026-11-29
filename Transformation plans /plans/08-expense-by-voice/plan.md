# 08: Expense by voice

| Field | Value |
| --- | --- |
| Rank | 8 of 10 |
| Wave | 2 (Support) |
| Size | S |
| Depends on | 01, 04 |
| Status | Not started |

Read `00-AGENT-GUIDE.md` before you start this plan.

## The one thing (DOTADIW)

Record money spent.

## Why it is in the plan

Profit means nothing without costs. One spoken sentence adds an expense and gives the owner a true net profit in the daily summary.

## Voice examples

- "Chai 20 rupaye"
- "Bijli bill 1800"
- "Auto ka 150"

## Scope

### In scope

- Add the expenses table.
- Add the intent add_expense with amount, category and note.
- Guess the category from a fixed word list: rent, electricity, wages, transport, food and other.
- Let the user change the category before the save.
- Show today expenses in a list.
- Add the lines Expenses and Net profit to the daily summary of plan 04, on the card and in speech.

### Out of scope

- Recurring expenses.
- Payroll.
- Monthly expense reports.

## Data and API

- Migration 008: table expenses.
- Routes: POST /api/expenses, GET /api/expenses?date=.

## Voice and safety policy

Policy: `confirm`

- This action changes money or stock.
- Read the result aloud. Wait for the user to say yes or to tap Confirm.
- Do not write data before the user confirms.
- Make undo available for 60 seconds, if the plan says so.

## Plan

1. Add migration 008.
2. Write the Zod schema.
3. Write the category guess.
4. Write the handler.
5. Build the ExpenseList component.
6. Change the daily summary route. Add expenses and net profit.
7. Write the tests in the table below.

## Test cases

Each row must pass.

| Voice input or state | Expected result |
| --- | --- |
| "Chai 20 rupaye" | An expense of 20 rupees in the food category is saved after confirm. |
| "Bijli bill 1800" | An expense of 1800 rupees in the electricity category is saved. |
| "Auto ka 150" | The category is transport. |
| "Kuch bhi 500" | The category is other. The user can change it. |
| The daily summary after an expense | Net profit equals gross profit minus expenses. |

## Failure fallback

- If voice fails, an Add expense form has the same fields.

## Performance target

- The save takes less than 1 second after the confirm.

## Completion checklist

Mark each item only after you test it.

### Feature checks

- [ ] The net profit in the summary equals gross profit minus expenses.
- [ ] The app writes nothing before the user confirms.
- [ ] The speech does not say net profit when the profit switch hides it.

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
