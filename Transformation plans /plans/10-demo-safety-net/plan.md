# 10: Demo safety net

| Field | Value |
| --- | --- |
| Rank | 10 of 10 |
| Wave | 2 (Support) |
| Size | S |
| Depends on | 01, 03 |
| Status | Not started |

Read `00-AGENT-GUIDE.md` before you start this plan.

## The one thing (DOTADIW)

Make the demo work every time.

## Why it is in the plan

Hackathon demos fail because of Wi-Fi, noise and empty data. This plan removes those risks and keeps the app honest about its fallback.

## Voice examples

- "(None. This plan has no voice command.)"

## Scope

### In scope

- Write a seed script with 40 products, 8 customers with balances and 7 days of sales.
- Add Hindi, Telugu and Kannada aliases to the seed products.
- Add a reset route that works only when DEMO_MODE is true and the owner is logged in.
- Cache the parsed JSON of the 10 demo sentences. Use the cache when the model fails or takes more than 4 seconds.
- Show a visible badge when the app uses the cache or the rule-based parser.
- Add a mic test button that checks the permission and shows the sound level.
- Keep the text box visible on the Billing screen.

### Out of scope

- Real data import.
- Production onboarding.

## Data and API

- Route: POST /api/demo/reset.
- Environment variable: DEMO_MODE.
- File: server/db/seed.js.

## Voice and safety policy

Policy: `light`

- This action does not change money or stock.
- Show a short message after the action.
- No confirm step is necessary.

## Plan

1. Write the seed script. Use the sample prices so that the sample sentence totals 265 rupees.
2. Write the reset route with the DEMO_MODE check and the session check.
3. Write the cache file for the 10 demo sentences.
4. Add the cache step after the model timeout.
5. Add the fallback badge.
6. Build the mic test button.
7. Write the tests in the table below.

## Test cases

Each row must pass.

| Voice input or state | Expected result |
| --- | --- |
| Reset | The data equals the seed data. |
| Reset when DEMO_MODE is not true | The route refuses the request. |
| The model is off and a demo sentence is spoken | The bill shows with the fallback badge. |
| Wi-Fi is off | The text box and the cache still make a bill. |
| The sample sentence with the seed prices | The total is 265 rupees. |

## Failure fallback

- Keep a recorded video of the full demo flow on the laptop.

## Performance target

- Reset takes less than 3 seconds.

## Completion checklist

Mark each item only after you test it.

### Feature checks

- [ ] The seed data does not change real data when DEMO_MODE is not true.
- [ ] The badge shows every time the cache or the rule parser is used.
- [ ] The 10 demo sentences give correct bills with the model off.

### Standard checks

- [ ] Each new route is behind requireAuth.
- [ ] Money values are integer paise. The code does not use floating-point math for money.
- [ ] Lint, type check and all tests pass. No existing test fails.

## Done when

- All items in the checklist are marked.
- Every row of the test table passes.
- You add a short note to the pull request. The note lists the files that you changed.
- You change the Status field to Done.
