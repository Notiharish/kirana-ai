# Kirana Voice AI transformation tracker

## Decisions

- Initially applied the supplied five-color palette. Restored the original Kirana AI palette at the owner’s request, using the archived V1 interface as reference. The counter, original workspace, and mobile branding use the original forest green, mint, and off-white colors.
- Kept the existing SQLite snapshot for products, sales, stock movements, customers, expenses, and returns. The new command API validates that snapshot and records a retry ID in the same transaction. This lets the counter and the original workspace at `/legacy` use one store without a data conversion.
- Reused the existing phone and PIN login and server sessions. Demo mode opens a separate SQLite database and restricts reset to a demo owner session.
- Kept the built-in parser available with zero model configuration. Optional model normalization is limited to unsupported order transcripts and times out after four seconds.

## Implementation

| Plan | Status | Result |
| --- | --- | --- |
| 01 Voice billing with read-back | Implemented | React Billing, hold or tap microphone, text fallback, editable quantities and prices, stock approval, read-back, explicit confirmation, receipt, and 60-second undo |
| 02 Kirana speech | Implemented | Hindi, Telugu, Kannada, and Hinglish quantities and aliases, pack handling, and rupee budgets rounded down to the next valid sale increment |
| 03 Udhaar by voice | Implemented | Customer selection, voice-prefilled signup, opening balances, credit limits, oldest-balance payment allocation, and last five account entries |
| 04 Spoken daily summary | Implemented | Today and yesterday in IST, bills, net sales, payment split, top products, expenses, customer balances, and owner profit control |
| 05 UPI and reminders | Implemented | Exact-amount QR, UPI settings, dues sorted by balance, and English or Hinglish WhatsApp drafts |
| 06 Inventory and voice restocking | Implemented | Stock search, low-stock filter, catalogue editor, and confirmed stock receipts with optional new cost |
| 07 Ask the shop | Implemented | Price, stock, and low-stock answers with voice read-back and choices for ambiguous products |
| 08 Expenses by voice | Implemented | Editable expense categories and payment method, confirmation, expense history, and net profit calculation |
| 09 Void and return | Implemented | Today-only voice and manual actions, partial returns, stock and ledger reconciliation, and original bill history |
| 10 Demo safety net | Implemented | Isolated 40-product, 8-customer, 7-day seed, ten cached phrases, reset, parser source indicator, microphone meter, and Docker Compose |

## Verification

- [x] TypeScript check and production build.
- [x] All 16 Vitest workflow tests.
- [x] Voice parser regression suite with all 707 supplied cases.
- [x] Isolated HTTP checks for authentication, demo seeding, idempotent writes, stale revisions, UPI QR, profit visibility and demo reset.
- [x] Headless Chrome checks for the sample bill, spoken-command edit and confirmation using transcripts, receipt, phone-width layout, profit visibility, and a simulated microphone.
- [x] A fresh Chrome profile opened `/legacy#settings` in demo mode and loaded Settings and its SQLite data through the demo session.
- [x] Verified from a temporary copy of the live database that signed-in data and revisions match across the counter and legacy screens. Tested that demo endpoints are unavailable in live mode.
- [x] Docker Compose configuration validation.
- [x] Built the final Compose image and verified the app on port 3000 with empty model settings and no `.env` file. The API and Chrome checks also passed against the container.
- [ ] Test real microphone transcription on a physical device and test the optional model with a configured key.

The first container build exposed a bundled SQLite library requirement on ARM64. The final image uses Debian Trixie and opens an in-memory SQLite database during the build to verify the native binding before startup.

## Submission

- The hackathon checklist is in the README. The GitHub repository is public.
- Detailed transformation plans remain in `Transformation plans `. Original reports, purchase records, GST invoices, batch tracking, stocktake, and backup tools are available through the original workspace.
