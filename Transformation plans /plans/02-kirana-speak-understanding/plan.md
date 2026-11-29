# 02: Kirana-speak understanding

| Field | Value |
| --- | --- |
| Rank | 2 of 10 |
| Wave | 1 (Standing ovation) |
| Size | M |
| Depends on | 01 |
| Status | Not started |

Read `00-AGENT-GUIDE.md` before you start this plan.

## The one thing (DOTADIW)

Understand how shopkeepers say quantity and money.

## Why it earns applause

The judges hear a real shopkeeper phrase and see the correct number. This shows that the app understands India, not only English.

## Demo moment

1. The owner says: "Dedh kilo cheeni, paav bhar dal, 50 rupaye ka tel."
2. The bill shows sugar 1.5 kg, dal 250 g and oil for 50 rupees. The app computes the oil quantity.
3. The owner says in Telugu: "రెండు కిలోలు బియ్యం." The bill shows rice 2 kg.

## Voice examples

- "Dedh kilo cheeni"
- "Paav bhar dal"
- "50 rupaye ka tel"
- "Dhai kilo atta"
- "Do dozen anda"
- "दो किलो चावल"
- "రెండు కిలోలు బియ్యం"
- "ಎರಡು ಕಿಲೋ ಅಕ್ಕಿ"

## Scope

### In scope

- Write the pure function normalizeQuantity(text, language).
- Support the number words aadha, paav, savaa, dedh and dhai.
- Support the numbers 1 to 20 in Hindi, Telugu and Kannada.
- Support the units kilo, gram, litre, ml, piece, packet and dozen.
- Support rupee amounts. Compute the quantity from the selling price.
- Support Devanagari, Telugu and Kannada digits.
- Add the missing Hindi, Telugu and Kannada aliases for rice, sugar, oil and dal.
- Call the function after the model. The model gives the spoken words. The code gives the number.

### Out of scope

- UI translation.
- Languages other than English, Hindi, Telugu and Kannada.
- Discounts and price changes.

## Data and API

- No new table.
- Add the fields qtyText and amountText to the item schema of plan 01.
- Put the module in web/src/core/normalizer.

## Voice and safety policy

Policy: `confirm`

- This action changes money or stock.
- Read the result aloud. Wait for the user to say yes or to tap Confirm.
- Do not write data before the user confirms.
- Make undo available for 60 seconds, if the plan says so.

## Plan

1. Add the fields qtyText and amountText to the intent schema and to the model prompt.
2. Write the number word tables for Hindi, Telugu and Kannada.
3. Write normalizeQuantity. It returns grams, millilitres or pieces.
4. Write amountToQuantity. Round down to 50 g, 50 ml or 1 piece.
5. Connect both functions to the draft builder. Use qty and unit when qtyText is empty.
6. Show the computed quantity and the line amount in the read-back.
7. Add the missing aliases to the seed script.
8. Make a corpus file of 60 phrases. Write the tests.

## Test cases

Each row must pass.

| Voice input or state | Expected result |
| --- | --- |
| "dedh kilo cheeni" | 1500 g |
| "dhai kilo atta" | 2500 g |
| "paav bhar dal" | 250 g |
| "aadha kilo dal" | 500 g |
| "savaa kilo cheeni" | 1250 g |
| "do dozen anda" | 24 pieces |
| "50 rupaye ka cheeni" with price 45 rupees per kg | 1100 g. The line is 49.50 rupees. |
| "दो किलो चावल" | Rice 2000 g |
| "రెండు కిలోలు బియ్యం" | Rice 2000 g |
| "ಎರಡು ಕಿಲೋ ಅಕ್ಕಿ" | Rice 2000 g |
| "10 rupaye ka namak" when 10 rupees buys less than 50 g | The app says the amount is too small. It asks the user. |

## Failure fallback

- If the normalizer cannot read a phrase, keep the model number. Show a yellow mark on the line.

## Performance target

- The normalizer runs in less than 10 ms for each phrase.

## Completion checklist

Mark each item only after you test it.

### Feature checks

- [ ] All 60 corpus phrases pass.
- [ ] The code computes money with integers only.
- [ ] A rupee-amount line never costs more than the spoken amount.
- [ ] The read-back says the computed quantity.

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
