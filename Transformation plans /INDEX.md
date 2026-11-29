# Kirana Voice AI: Hackathon Plan Index

This plan has 10 features. Each feature has one job (DOTADIW). The app is a React single-page app with an Express and SQLite server.

Start with `00-AGENT-GUIDE.md`. Do the plans in the order below. Use `DEMO-SCRIPT.md` for the final demo. `BACKLOG.md` lists the work that is out of scope.

## Top 5: the standing-ovation features

These plans come first. Each plan gives one moment that the judges remember.

| Rank | Feature | The moment | Plan |
| --- | --- | --- | --- |
| 1 | Voice billing with read-back | A spoken sentence becomes a correct bill in 3 seconds. The app reads it back. | [plan.md](plans/01-voice-billing-with-read-back/plan.md) |
| 2 | Kirana-speak understanding | The app understands "dedh kilo", "paav" and Telugu numbers. | [plan.md](plans/02-kirana-speak-understanding/plan.md) |
| 3 | Udhaar by voice | The owner asks "Ramesh ka kitna baaki?" and hears the balance. | [plan.md](plans/03-udhaar-by-voice/plan.md) |
| 4 | Spoken daily summary | One spoken report of the whole day. | [plan.md](plans/04-spoken-daily-summary/plan.md) |
| 5 | Get paid: UPI QR and WhatsApp reminder | A QR code and a WhatsApp reminder with one tap. | [plan.md](plans/05-get-paid-upi-qr-and-whatsapp-reminder/plan.md) |

## All 10 plans in work order

| Rank | Feature | Size | Depends on | Plan |
| --- | --- | --- | --- | --- |
| 1 | Voice billing with read-back | L | None | [plan.md](plans/01-voice-billing-with-read-back/plan.md) |
| 2 | Kirana-speak understanding | M | 01 | [plan.md](plans/02-kirana-speak-understanding/plan.md) |
| 3 | Udhaar by voice | M | 01 | [plan.md](plans/03-udhaar-by-voice/plan.md) |
| 4 | Spoken daily summary | S | 01, 03 | [plan.md](plans/04-spoken-daily-summary/plan.md) |
| 5 | Get paid: UPI QR and WhatsApp reminder | M | 03 | [plan.md](plans/05-get-paid-upi-qr-and-whatsapp-reminder/plan.md) |
| 6 | Stock list and voice restock | M | 01 | [plan.md](plans/06-stock-list-and-voice-restock/plan.md) |
| 7 | Ask the shop | S | 01 | [plan.md](plans/07-ask-the-shop/plan.md) |
| 8 | Expense by voice | S | 01, 04 | [plan.md](plans/08-expense-by-voice/plan.md) |
| 9 | Cancel or return by voice | M | 01, 03, 04 | [plan.md](plans/09-cancel-or-return-by-voice/plan.md) |
| 10 | Demo safety net | S | 01, 03 | [plan.md](plans/10-demo-safety-net/plan.md) |

Size: S is a few hours of work. M is half a day. L is one day.

## Minimum demo

If time is short, finish plans 01, 03 and 04. These three plans make a full demo: speak a bill, track udhaar and hear the day summary.

## Order of work

1. Do plans 01 to 05. Finish each plan before the next plan.
2. Do plans 06 to 10. They make the app complete and safe to demo.
3. Do a full run of `DEMO-SCRIPT.md` two times.
