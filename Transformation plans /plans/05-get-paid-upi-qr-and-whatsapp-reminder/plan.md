# 05: Get paid: UPI QR and WhatsApp reminder

| Field | Value |
| --- | --- |
| Rank | 5 of 10 |
| Wave | 1 (Standing ovation) |
| Size | M |
| Depends on | 03 |
| Status | Not started |

Read `00-AGENT-GUIDE.md` before you start this plan.

## The one thing (DOTADIW)

Help the owner collect money.

## Why it earns applause

A voice app that ends with money in the bank wins the room. The owner shows a QR code and sends a polite reminder with one tap.

## Demo moment

1. After a bill, the owner says: "QR dikhao." A QR code shows the exact amount.
2. The owner says: "Ramesh ko yaad dilao."
3. WhatsApp opens with a ready message. The message has the name, the balance and a UPI pay link.
4. The owner taps Send. The app never sends the message by itself.

## Voice examples

- "QR dikhao"
- "Ramesh ko yaad dilao"
- "Kisko kitna dena hai?"

## Scope

### In scope

- Add a Shop settings form with the shop name and the UPI ID.
- Build the UPI link with the fields pa, pn, am and cu.
- Show the QR code with the exact amount on the bill screen.
- Add the intents show_qr, remind_customer and list_dues.
- Write the reminder text in English and in Hinglish. Let the owner choose.
- Open a wa.me link only when the owner taps.
- Show a list of dues. Put the largest balance first.

### Out of scope

- Automatic sending.
- The WhatsApp Business API.
- A payment gateway or an automatic payment check.
- Ageing buckets.

## Data and API

- Migration 005: table settings with the keys shopName, upiId and reminderLanguage.
- No payment data is stored.

## Voice and safety policy

Policy: `light`

- This action does not change money or stock.
- Show a short message after the action.
- No confirm step is necessary.

## Plan

1. Add migration 005 for the settings table.
2. Build the Shop settings form.
3. Write buildUpiLink(upiId, name, amount, note).
4. Add the QR component. Use a client-side QR library.
5. Write the reminder templates in two languages.
6. Write the intents show_qr, remind_customer and list_dues.
7. Build the DueList screen with a Remind button.
8. Write the tests in the table below.

## Test cases

Each row must pass.

| Voice input or state | Expected result |
| --- | --- |
| "QR dikhao" after a bill of 265 rupees | The link has am=265.00, cu=INR and the saved UPI ID. |
| "QR dikhao" with no UPI ID | The app asks the owner to add a UPI ID. |
| "Ramesh ko yaad dilao" | A WhatsApp link opens with the name and the balance. The app does not send. |
| "Ramesh ko yaad dilao" when Ramesh has no phone number | The app asks for the phone number. |
| "Ramesh ko yaad dilao" when the balance is 0 | The app says there is no balance. |
| "Kisko kitna dena hai?" | The app lists the customers with a balance. The largest balance shows first. |

## Failure fallback

- If the QR library fails, show the UPI link as text with a Copy button.

## Performance target

- The QR code shows in less than 1 second.

## Completion checklist

Mark each item only after you test it.

### Feature checks

- [ ] The QR amount equals the bill total to the paise.
- [ ] The app never sends a message without a user tap.
- [ ] The phone number has the prefix 91 in the link.
- [ ] The message has no cost and no profit.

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
