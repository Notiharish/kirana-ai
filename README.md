# Kirana AI V1.0

Kirana AI is a browser-based store assistant for turning customer orders into bills, tracking inventory, issuing receipts, and reviewing sales and gross profit. The prototype stores its data in a local SQLite database and is intended for a single-device workflow.


## Transformed counter

Kirana Voice AI opens to Billing and uses React, TypeScript, Vite and Tailwind CSS. The Express server shares the existing SQLite store through `better-sqlite3`. The original workspace remains at [`/legacy`](http://127.0.0.1:4173/legacy) for the full reports, GST, purchases, batches, stocktake, receipt profile and backup tools.

### Run the hackathon demo

```sh
docker compose up --build
```

Open [Kirana Voice AI on port 3000](http://localhost:3000). The compose service starts in demo mode and opens Billing with sample data. It needs Docker and internet access for the initial image and dependency download. The running app works with the built-in parser with no API key or `.env` file. Use **Settings → Reset demo data** to start over. The Docker volume contains demo data only.

For a local demo without Docker, use Node.js 24 or later.

```sh
npm ci
npm run build
npm run start:demo
```

Open [the local counter](http://127.0.0.1:4173). Use `npm start` without demo mode to open the live store with your existing login and `kirana.db`. If the server is already using port 4173, start the demo on a different port with `PORT=4174 npm run start:demo`. Restart existing Node processes after updating the server code.

### End-to-end workflow

| Phase | Operator action | Tool | Result and next phase |
| --- | --- | --- | --- |
| Open the counter | Sign in with the store phone and PIN, or open the isolated demo | Express, bcrypt PIN check, cookie session and SQLite | The authenticated workspace loads the current store revision and catalogue for billing. |
| Capture the order | Hold or tap the mic, or type a sentence and select **Run command** | Browser Web Speech API or the text field | An editable transcript goes to the parse endpoint. The app stores no audio. |
| Interpret and review | Check products, quantities, customer, payment, and low-stock warnings | Multilingual rules, Fuse.js, optional model fallback, and Speech Synthesis | A bill draft shows the computed total, stock and any choices to resolve before confirmation. |
| Confirm and issue a receipt | Say **Haan** after the read-back, or tap **Review and confirm** followed by **Confirm** | Zod validation and revision-checked SQLite transaction | A sequential bill number, stock movements and payment details are persisted together. The receipt can be printed, shared, or opened with an exact-total UPI QR. |
| Manage the shop | Restock, receive an Udhaar payment, add an expense, or reverse today's bill after reviewing | Counter commands, account allocation, and existing store rules | The action records its stock movement, ledger entry or reversal. Reports and balances use the updated records. |
| Review and share | Ask for today or yesterday's summary, check dues, or preview a WhatsApp reminder | IST reporting, Speech Synthesis, and links to WhatsApp | The summary shows totals and owner-controlled profit. A reminder opens only when you tap the WhatsApp link. |
| Test and recover | Test the mic, reset the isolated demo, or use the original backup tools for live data | Browser AudioContext, demo seed and legacy backup service | The mic check shows a live level. Demo reset recreates sample data. Backup exports support the live store restore workflow. |

Try **2 kilo chawal, 1 litre sunflower oil, 3 Parle-G, cash** for a ₹265 draft in the demo. Saying **1 litre tel** or **ఒక లీటరు నూనె** asks you to choose when the catalogue has multiple oils. Then run **Make the oil 2 litre** and **Haan**. Try **Ramesh ka kitna baaki?** for a balance, or **Aaj ka hisaab batao** for a daily summary.

The rule parser works on the local server when the internet is unavailable. Browser speech recognition may still need an internet connection. The optional server model uses the environment variables in [`.env.example`](.env.example). When configured, unsupported order text can be sent to the model for normalization. The output still passes through local catalogue rules and requires review. See [tracker.md](tracker.md) for implementation details and test results.

To use OpenAI for dictation and Voice Edit, copy `.env.example` to `.env` if you do not already have one, set `KIRANA_STT=openai`, and fill in `OPENAI_API_KEY`. Restart the server. The server sends short microphone recordings to OpenAI using the selected dictation language. Kirana AI does not store the audio. The default transcription model is `gpt-transcribe`, and `KIRANA_STT_MODEL` can override it. Billing read-back uses browser speech synthesis. Without this configuration, the mic uses browser speech recognition. If OpenAI transcription fails, the next mic attempt uses browser dictation for the rest of that page session. Typed commands are available in either mode.

```sh
npm run typecheck
npm test
npm run test:voice
```


## Run the app

1. Install Node.js 24 or later. Run `npm ci` and `npm run build` from this folder.
2. Set up the store owner using the command below. Run `npm start` and open `http://127.0.0.1:4173/`. If that port is already in use, stop the previous preview server or start this server with `PORT=4174 npm start` and use that port.
3. Use the dialing code at the start of the **Phone number** field to choose your country or region. India (+91) is selected by default. Enter your configured phone number and PIN, then sign in. Check that **Database connected** appears. The server creates `kirana.db` beside `server.js`. An empty database starts with 20 sample products and their opening stock, after the owner opens the counter. If migrating from the old browser storage, open `/legacy` on the same origin first.
4. To transfer legacy data from another browser, port, or file URL, export a JSON backup from the old app and import it through **Settings → Import backup** on the original workspace at `/legacy`. Automatic migration runs only while the database is empty and leaves the legacy browser copy intact.

### Set up the store login

Run the following from the app folder in Bash. Replace the example phone number with yours. The prompt hides the PIN while you type.

```bash
bash -c 'read -rs -p "Choose a 4–6 digit PIN: " kirana_pin; echo; printf "%s\n" "$kirana_pin" | npm run setup-login -- +919876543210'
```

The app supports one store-owner login and requires no SMS. Running setup again replaces the owner credentials and signs out all active sessions. The catalog and sales dataset is preserved. PINs are hashed with bcrypt. Random session tokens are kept in an HttpOnly, SameSite=Lax cookie, and only their hashes are stored in SQLite. Sessions expire after 12 hours. **Settings → Sign out** deletes the current session on the server. Login attempts are capped at 5 per phone and 20 per IP per 15-minute window.

Local HTTP is supported for the demo. In production mode, set `APP_ORIGIN` to the HTTPS URL of the reverse proxy and preserve its host header when forwarding. The Node server still listens on loopback. Cookies use the Secure flag in production. Without explicit proxy trust, clients behind one proxy share its IP limit.

Typing and pasting orders work without a dictation tool. The current app needs the Node server running to read and save data.

## Hackathon submission checklist

The judges start the app from the submitted GitHub code. A build that fails to start cannot advance.

- [x] Make the GitHub repository public so judges can open and clone it.
- [x] Add `docker-compose.yml` and verify a clean Docker build starts with one Compose command.
- [x] Publish port 3000 in `docker-compose.yml` and verify that opening it shows Billing.
- [x] Verify startup and the main screen without any API keys. The dictation card identifies the built-in parser or demo cache.
- [x] Include `.env.example` with placeholder values and verify that the app starts without a `.env` file.
- [ ] Verify roughly 300 or more lines of original code written during the hackathon. A starter template with small edits does not qualify.

The public repository contains the source for the Compose demo. The demo opens with a sample store.

## Tools and source files

| Tool or file | Role in the workflow |
| --- | --- |
| [web/src/main.tsx](web/src/main.tsx) | Starts the React counter and coordinates sign-in, voice commands, review, and confirmation. |
| [web/src/panels](web/src/panels) | Holds the inventory, customer, summary, history, payment, and microphone components. |
| [transformation/intents.js](transformation/intents.js) | Interprets transcripts against store vocabulary and resolves product and customer choices. |
| [transformation/commands.js](transformation/commands.js) | Validates confirmed commands and applies store rules before the database transaction completes. |
| [docker-compose.yml](docker-compose.yml) | Starts the demo with an isolated SQLite volume and publishes port 3000. |
| [index.html](index.html) | Contains the original sign-in shell and layout for the workspace available at `/legacy`. |
| [styles.css](styles.css) | Provides shared styles for layout, tables, buttons, and dialogs. Panel-specific styles live alongside each panel in `panels/`. |
| [app.js](app.js) | Starts the browser app, routes navigation and shared actions, and reads and saves state through the SQLite API. |
| [store-model.js](store-model.js) | Defines the store data format, seed catalog, and validation shared by the browser and server. |
| [Kirana_AI_V1.html](Kirana_AI_V1.html) | Original standalone version included for reference. |
| [server.js](server.js) | Serves the UI with Express, verifies sign-in, rate-limits login, and protects the state API. Validates writes and rejects out-of-date saves. |
| [auth.js](auth.js) | Provisions the owner and manages hashed PINs and sessions using bcryptjs, Node crypto, and SQLite. |
| **Database** | **SQLite via `better-sqlite3`**, in a single `kirana.db` file. A versioned snapshot stores products, confirmed sales, stock movements, cash-day records, and settings together so a sale and its stock deductions are saved atomically. |
| Wispr Flow, optional | Dictates into the focused order field using the user's normal shortcut. The app receives the resulting text. |
| Browser download and print tools | Download receipts, CSV exports, and JSON backups. The print dialog can print a receipt or save it as a PDF where supported. |

### Find original workspace code by panel

Open the panel’s `.html` file for its layout, `.js` file for its behavior, and `.css` file for its styles. Dialogs for a panel live in its `-dialogs.html` file.

| Panel | Start here |
| --- | --- |
| Home | [Layout](panels/home.html) · [Dashboard and cash operations](panels/home.js) |
| Billing | [Layout](panels/billing.html) · [Cart and dictation](panels/billing.js) · [Order parser](panels/order-parser.js) · [Saved drafts](panels/billing-drafts.js) · [Checkout, returns, and receipts](panels/billing-checkout.js) |
| Inventory | [Layout](panels/inventory.html) · [Products, restocking, and CSV import](panels/inventory.js) |
| Reports | [Layout](panels/reports.html) · [Calculations, history, and exports](panels/reports.js) |
| Settings | [Layout](panels/settings.html) · [Store profile, account, and backup](panels/settings.js) |
| Customers | [Dialogs](panels/customers-dialogs.html) · [Customer accounts, payments, and statements](panels/customers.js) |
| Sign-in | [Form in the app shell](index.html) · [Phone entry and sign-in](panels/login.js) |

## Original workspace workflow

| Phase | Actions | Artifact and purpose | Handoff to the next phase |
| --- | --- | --- | --- |
| Initialize and configure | Open the app. In **Settings**, enter a store name and select **Save settings**. | Local dataset and store settings. The store name is captured on future sales for their receipts. | The catalog supplies products, aliases, prices, and available stock to Billing. |
| Register products | In **Inventory**, select **Add product**. Enter a name, a unique SKU, category, sale unit, purchase and selling prices, opening stock, low-stock threshold, and optional aliases. Set whether the product is active and select **Save product**. | Product record and opening stock movement. The movement records the starting balance. | Active products can be matched by the order parser or selected manually. |
| Capture an order | On **Home**, choose an order language and select **Start listening**. A recognized transcript opens a draft in Billing. In Billing, use the mic to watch the live transcript and build the bill when dictation ends. Type, paste, or use your **Wispr Flow** shortcut as needed. Demo orders live under **Try an example**. | Order transcript in the input field. It holds the requested products and quantities. | **Build bill** reads the transcript against the active catalog. |
| Build and resolve the draft | Select **Build bill**. Review any unresolved phrases. Correct the text and rebuild, or explicitly discard unresolved phrases, check which items the draft retained, and add missing products manually. | Draft line items and parser feedback. Recognized quantities for the same SKU are combined. | The draft feeds the bill preview and the pre-confirmation stock and quantity checks. |
| Review the bill | Use **Add item manually** to add a product and quantity. Edit quantities or remove lines. Choose Cash, UPI, or Udhaar, and enter a customer name for Udhaar. Check the customer total and stock warnings. Use **Clear draft** to abandon the order. | In-memory bill preview with line amounts, totals, and validation feedback. | **Confirm sale & generate receipt** becomes available once the draft is valid and storage is ready. |
| Confirm the sale | Select **Confirm sale & generate receipt**. The app checks the draft, deducts stock, adds sale-linked stock movements, and saves the confirmed sale and inventory updates together. | Confirmed sale with line-item snapshots, negative stock movements, and a customer receipt. | The sale updates Home and Reports, and the new stock balances flow into Inventory and the next bill. |
| Deliver or retrieve the receipt | Use **Download text** or **Print / Save PDF**. Reopen a saved receipt from transaction history. | Receipt with the store name, receipt ID, date, item quantities, unit prices, line amounts, and total. | The customer can keep a copy, and the store can find the sale again by receipt ID. |
| Maintain stock and products | Search by product, SKU, or alias and filter for all, low-stock, or inactive products. Use **Edit** to update product details and **Restock → Add stock** to record incoming stock. | Updated catalog and stock ledger. Stock corrections, restocks, and unit changes are visible in **Stock movements**. | Updated balances and prices apply to subsequent billing. Low-stock items surface on Home and in Inventory. |
| Review sales and export | Use Home for period totals, average bill value, payment split, outstanding Udhaar, the sales chart, top items, and recent transactions. In **Reports**, choose a preset or custom date range and optionally compare with the previous period. Export sale lines or a grouped summary. | Dashboard views, filtered sales history, and spreadsheet-ready CSV files. | Use the sales export to review revenue and gross profit, and the catalog export to review current stock and prices. |
| Back up or recover | Go to **Settings → Export backup**. To recover or transfer data, select **Import backup**, choose the JSON file, and confirm replacement. **Reset demo data** restores the sample catalog and clears local sales and cash-day records after confirmation. | Full JSON backup, restored local dataset, or fresh demo dataset. | The restored or reset dataset becomes the starting point for the next session. Export a backup before replacing or resetting data you want to keep. |

## Billing and inventory details

- **Order recognition.** The rule-based parser matches exact catalog names and supported aliases, quantities, and unit patterns. Samples cover English, Hinglish, Hindi, Kannada, Telugu, and gram-to-kilogram conversion. It accepts line breaks and common list bullets. Telugu support includes number words, Telugu digits, supported units, and default Telugu aliases for sample products with their original catalog names. Add custom aliases in **Edit product** to support other names.
- **Draft validation.** Unknown or ambiguous products, incompatible units, and invalid quantities require review. Changing a transcript after building requires rebuilding or clearing the transcript before confirmation. A stock shortage requires the line’s **Sell anyway** approval before confirmation. Changing the quantity or stock balance requires a new approval. Drafts are saved in the browser. Use **Hold bill** and the draft tabs to work on several orders and resume after a reload.
- **Units and pricing.** Products are sold by kilogram, litre, or piece. Stock and quantities use grams, millilitres, or whole pieces internally. Prices use integer paise and line amounts are rounded to the nearest paise. Gross profit equals revenue minus the purchase cost captured at confirmation. Report periods and receipt timestamps use India Standard Time.
- **Product edits.** Changing a SKU updates references in saved sales, stock movements, and the current draft. Historical sale names, units, prices, and amounts remain as recorded. Editing current stock writes an adjustment movement. When changing the sale unit, enter stock and the low-stock threshold in the new unit and review both prices. The ledger records the new balance and preserves the units of earlier movements. Re-enter the quantity for an affected draft line before confirming.

## Home dashboard

- **Metrics.** Switch between Today, Yesterday, and This week. The current week starts Monday in India Standard Time. Period sales, average bill value, payment split, and revealed gross profit follow the switch. Outstanding Udhaar and current low stock are independent of the selected period. Older bills without payment information appear as **Unrecorded**. Select the eye control to show or hide Home's gross profit and margin.
- **Voice billing.** Use **Start listening** and allow microphone access in a browser that supports speech recognition. The app opens the recognized order in Billing and flags lines it cannot match. **New bill** still supports typing, samples, and Wispr Flow. [Web Speech API browser compatibility](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition#browser_compatibility)
- **Sales chart and top items.** Tap any bar to see the date and total. The chart highlights today and compares it with the same weekday one week earlier. The top five list ranks items by the quantity sold in their sale units since Monday.
- **Low stock.** Restock directly from a row, or use **View all** to open Inventory with the low-stock filter. **Share reorder list on WhatsApp** opens a prefilled message for all active low-stock products. Choose the wholesaler and send it from WhatsApp. [WhatsApp click-to-chat help](https://faq.whatsapp.com/5913398998672934/)
- **Bills and Udhaar.** Sequential bill numbers follow the saved sales order. Open **Record payment** on an Udhaar bill to record a full or partial Cash or UPI collection. Collections reduce the outstanding balance and leave the original sale in the Udhaar split.
- **Void and return.** Either action reverses the full bill, restores its quantities to stock, and keeps the original bill number and reversal entry in history. Sales totals exclude the reversed bill from its original period. If a product's sale unit changed, resolve the unit mismatch before reversal. Handle any cash or UPI refund separately.

## Billing at the counter

- **Dictation and repairs.** Choose a language and use the Billing mic to see the live transcript. The bill builds when capture ends. Tap a suggested product to fix a recognized typo or ambiguity, or register an unknown product from the feedback. Editing the transcript and rebuilding applies the text again. The browser controls microphone permissions and language support. [Browser speech recognition compatibility](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition#browser_compatibility)
- **Item entry and quantities.** Search by product, alias, or SKU, or use **Scan barcode**. Use + and − to adjust a line, or select ¼, ½, or 1 kg/L for a loose product. The line shows the current stock balance. **Sell anyway** records an explicit approval on the sale and permits a negative balance until the product is restocked, corrected, or the bill is reversed.
- **Drafts and privacy.** **Hold bill** parks the current order in a browser-saved tab. The tabs include items, transcript repairs, and checkout details and are tied to the browser and site address. A JSON store backup does not include those drafts. Confirming or clearing a bill removes its tab. **Read bill aloud** speaks the items and customer total in English. **Show owner totals** reveals cost and gross profit until hidden or until you switch drafts or leave Billing.

## Counter operations

- **Quick actions.** Home opens a new bill, records a payment against any open Udhaar bill, adds an expense, opens the restock product picker, or scans a barcode. Set each product’s unique barcode in **Inventory → Edit**. A scanner that types the code and presses Enter works in the scan field. You can also type the barcode or SKU. A match adds one sale unit to the draft. The camera option requires a compatible browser and permission. [Barcode Detection API compatibility](https://developer.mozilla.org/en-US/docs/Web/API/BarcodeDetector#browser_compatibility)
- **Debtors.** For an Udhaar sale, enter the customer name, optional WhatsApp number, and optional due date. The default due date is seven days after the sale, including for earlier Udhaar bills without a saved date. Home shows the five largest balances and days overdue from their earliest unpaid bill. Bills are grouped by saved phone number, or by name when no phone is saved. **Mark received** records a full or partial payment against a selected bill. **Remind on WhatsApp** previews the balance and recipient before opening WhatsApp for you to send. [WhatsApp click-to-chat help](https://faq.whatsapp.com/5913398998672934/)
- **Today's cash.** Set the opening cash or leave it at zero. Expected cash is opening cash plus cash sales and cash Udhaar collections, minus cash expenses. UPI expenses are recorded separately from the cash total. **Close day** saves counted cash and the difference, and locks the day's cash entries. A void removes an open-day cash sale from the drawer calculation. A return leaves the original cash receipt in the record, so log any cash refund under **Add expense** on the day it is paid.
- **Alerts.** Record the earliest batch expiry on each applicable product. The Home alert links to products that have expired or will expire within seven days and still have stock. Stock validation flags negative or inconsistent balances. **Back up now** starts a JSON download and records the export date for the reminder. Confirm that the browser saved the file.

## Inventory and catalog import

- **Overview.** Inventory shows total products, low-stock and out-of-stock counts, and the cost of positive stock on hand. Filter by category, stock or expiry, or by items with no sales in 30 or 60 days. Sort by name, stock, last sale, or margin. The table shows below-cost prices, last restock, and seven days of sales. The reorder estimate covers recent demand or the reorder threshold, with a minimum suggestion of one sale unit for low-stock items.
- **Product maintenance.** The phone layout puts Edit, Restock, and Duplicate in a **⋯** menu. **Duplicate** copies the unit, category, prices, and low-stock threshold into a new product with zero opening stock. The product editor flags aliases used by other active products and offers Hindi, Kannada, and Telugu aliases for known catalog names.
- **CSV onboarding.** Choose **Inventory → Import CSV → Download template** to get the column names and an example row. Use a unique SKU for each product. Review the preview and correct any flagged rows before importing. The import saves all products and their opening balances together. Catalog CSV files are suitable for adding new SKUs. The JSON backup restores the original catalog and its stock history.
- **Stock movements.** Filter by product or SKU, movement type, and an inclusive date range in India Standard Time. Use **Export movements** to download all rows matching those filters.

## Customer khata and checkout

- Open **Customers** on Home or use **Choose customer** in Billing. Save the customer’s phone, address, credit limit, and any opening paper-khata balance. Add known old spellings under **Names used on older bills** to link matching, unassigned history. The app protects bills already linked to a saved customer. New Udhaar bills require a saved customer and must fit their remaining credit.
- Use **Payment received** on Home or on a customer’s row to record Cash or UPI against the account. It reduces the opening balance first and then the oldest unpaid bills. Older bills without a customer can still be paid individually. **Statement** shows purchases, returns, opening balance, and collections. You can download CSV or open a statement draft in WhatsApp.
- Edit the unit price on a bill line, add a rupee discount or signed round-off, or use **Add one-off item**. One-off items have no catalog stock movement. Enter an optional purchase cost to include it in gross profit. Reports allocate bill-level adjustments proportionally across the original lines.
- The order parser recognizes **dedh**, **dhai**, **paav**, **savaa**, and dozens for active catalog items. A rupee-amount order such as **₹50 ka sugar** calculates the largest billable quantity at the catalog price and supported unit precision without exceeding the requested amount. Review stock and any rounding in the draft.
- Choose **UPI / QR** in Billing to display a QR for the current bill total. Save your UPI ID in Settings first. Check that the payment arrived before confirming the sale.
- Choose **Void / Return → Return selected quantities** to return part of a bill. Only returned catalog quantities go back in stock, and the original bill stays in history. Returns reduce net sales and outstanding Udhaar, where applicable. Refund any amount already paid separately and record cash refunds as cash expenses.
- Save your UPI ID in **Settings → Store profile**. A UPI bill can display a QR and payment link for the amount. Confirm the transfer in your payment app before recording the sale. **Share on WhatsApp** opens a receipt draft, addressed to the saved customer’s phone when available.

## Reports

- **Periods and comparison.** Reports use India Standard Time and inclusive date ranges. Compare a bounded range with the immediately preceding equivalent range. **This month** compares month-to-date with the same elapsed dates of the previous month, through that month’s end at most.
- **Sales and history.** Metrics and exports exclude voids and returns. History retains those bills with their original numbers and reversal status. Search by bill number, customer, name of a sold product, or SKU. Use **Show items** to expand a bill. **Show owner totals** reveals cost, profit, margin, and profit sorting, and also includes cost and profit in exports.
- **Breakdowns.** Group the trend by day or Monday-start week and tap a bar to read its value. Switch to product, category, customer, payment mode, current stock, or hourly sales. Category totals use current product categories. Stock always reflects current on-hand balances. Customer balances reflect all outstanding Udhaar.
- **Exports.** Choose sale lines or a summary by day, product, category, customer, or payment mode. CSV and Excel export the full selected period. **Print / Save PDF** opens the browser print dialog, where you can choose **Save as PDF**.

## Settings and account

- **Store profile.** Set the store contact details, owner name, logo, receipt header and footer, GST registration details, and UPI ID. Reopened receipts keep the original sale’s store name and use the current profile for branding and contact details.
- **Account and security.** The account card shows the signed-in phone and active session count. Changing the login phone or PIN requires the current PIN and closes all sessions. **Sign out of all devices** also closes the current session.
- **Backup and restore.** Settings shows the last JSON backup export, and Home flags old or missing backups. In **Danger zone**, choose a JSON backup, then type the current store name and enter the current PIN. Restore replaces the store dataset and profile. Sign-in credentials are managed separately from the backup.
- **Catalog onboarding.** **Start fresh with my own catalog** creates an empty catalog and opens CSV import. **Reset demo catalog** restores sample products. Both preserve the profile and require the current PIN and store name. They are available before recording sales, stock operations, or cash-day records.

## Exported artifacts

| File | Contents and use |
| --- | --- |
| `kirana-catalog-YYYY-MM-DD.csv` | One row per product with SKU, category, aliases, unit, prices, current stock, threshold, and active status. Use it for spreadsheet review of the catalog. |
| `kirana-movements-YYYY-MM-DD.csv` | Filtered stock movements, including product, type, quantity, unit, date, and reason. |
| `kirana-sales-<group>-<from>-<to>.csv` or `.xlsx` | Sale lines or grouped totals for the selected period. Voids and returns are excluded. Cost and profit columns require **Show owner totals**. |
| Browser-generated report PDF | The selected report and date range in a print-ready format. Choose **Save as PDF** in the print dialog. |
| `kirana-receipt-<receipt-id>.txt` | Plain-text customer receipt. **Print / Save PDF** also provides a print-ready version through the browser. These are prototype sales receipts and do not serve as GST tax invoices. |
| `kirana-backup-YYYY-MM-DD.json` | Versioned copy of customers, products, sales, stock movements, cash-day records, and settings. This is the file accepted by **Import backup**. Imports are validated before they replace local data. |

## Try one complete sale

With fresh sample data, open **Billing**, select **English · 3 items** or **తెలుగు**, then select **Build bill**. The draft should contain **2 kg of rice, 1 L of sunflower oil, and 3 Parle-G packets**, with a **₹265** customer total and **₹53** gross profit. Choose a payment mode and confirm the sale to generate a receipt, check the three deductions in **Inventory → Stock movements**, then find the sale in **Reports**. Export a JSON backup from **Settings** to keep a copy of the resulting dataset.

The server listens on the local device only. Browser reloads and server restarts reuse the same database file. Use **Export backup** for portable recovery and keep the server folder and its database on the device. The app has no cloud sync. Browser speech recognition or Wispr Flow may use their own speech service.

## Purchases, stocktake, staff, and phone access

- **Purchases.** In Inventory, add a supplier, then use **Record purchase** for an invoice with one or more product lines. Each line increases stock and sets the latest purchase cost for that product. Confirmed bills retain their original costs. Use **Suppliers** to see invoice charges, amounts paid at purchase, later payments, and the outstanding balance. Supplier payments stay in the supplier ledger.
- **Batches and stocktake.** Enter batch numbers and expiry dates on purchase lines. **Tracked batches in stock** calculates remaining stock by consuming the oldest recorded stock first. Untagged receipts, returns, and positive stock corrections enter as untracked stock. Changing the sale unit starts a new set of stock quantities. **Stocktake** records the expected and counted quantity for one product and logs the difference as a stock adjustment.
- **Staff.** Use **Settings → Staff accounts** with the owner PIN to provision or remove a separate phone and PIN. Staff open directly into Billing and can save new bills. The server denies other staff writes. Billing currently loads the shared store dataset, including stock costs and customer data. Sessions lock after 15 minutes of inactivity and have a maximum lifetime of 12 hours.
- **Automatic backups.** The Node server writes a store-data JSON snapshot to the local `backups/` folder once per India calendar day while running, checks for a new day every ten minutes, and retains up to 14 daily snapshots. Use **Settings → Restore JSON backup** with the owner PIN to restore one. These snapshots contain store records and exclude login credentials. The folder lives on the same machine as SQLite.
- **Install and use on a phone.** The phone app connects to the same store and needs an active connection. See [Install on your phone](#install-on-your-phone).
- **GST invoices.** Set regular registration, GSTIN, and address in Settings. Set each relevant product's HSN and GST-inclusive rate in Inventory. At checkout choose the local retail GST invoice option for same-state, taxable sales to unregistered buyers below ₹50,000. The invoice freezes GSTIN, address, product tax rates and HSN and shows the CGST/SGST breakdown. Revenue reports still use gross bill amounts. This flow covers local CGST/SGST sales. Interstate sales, registered buyers, UTGST, exemptions, GST credit notes, e-invoicing and filing need separate workflows. [CBIC invoice rules](https://cbic-gst.gov.in/gst-invoice-rules.html)


## Multilingual voice-training files

The [voice-training folder](voice-training/) contains all 28 original files from the supplied training ZIP. The files contain 22,535 labeled synthetic text examples in English, Telugu, Hindi, Kannada, and mixed-language orders.

| Folder | Contents |
| --- | --- |
| [Catalog](voice-training/catalog/) | Product concepts, store SKU mapping template, and alias collision data |
| [Lexicon](voice-training/lexicon/) | Language vocabularies, number words, quantity phrases, brand names, and romanized spellings |
| [Corpus](voice-training/corpus/) | Train, validation, and test splits, a combined CSV, and language-specific JSONL copies |
| [Evaluation](voice-training/evaluation/) | Original regression fixtures, seed alias suggestions, legacy harness, and historical results |

Billing uses a compact [runtime vocabulary](panels/voice-vocabulary.js) from the dataset. It recognizes phrases such as **quarter kilo**, **పావుకిలో**, **पौना किलो**, and **ಒಂದೂವರೆ ಕಿಲೋ**. Suggested product aliases apply only when the active inventory has the matching sample SKU, name, and sale unit. Use the Inventory product editor for verified aliases on other products. The corpus remains available for future text-model training. Speech-to-text still comes from the browser, and the app parses the resulting transcript. An exact weight or volume can select one piece of a matching labeled pack. If the catalog also has a matching loose product, Billing asks which one to use.

Run `npm run test:voice` to check the integrated parser against the 707 supplied regression cases and added checks for mixed-language orders, unit mismatches, and ambiguous products. Tests use in-memory sample products.

## Install on your phone

Kirana AI is an installable web app with billing, inventory, customer balances, purchases, and reports connected to the existing SQLite database. Use your existing login. Leave the computer running while the phone is connected.

1. On a trusted private Wi-Fi network, stop the current desktop server, then run `npm run start:mobile` from this folder. The command keeps the desktop address at `http://127.0.0.1:4173/` and prints an HTTPS address for your phone. It creates a private SQLite backup at `backups/before-mobile.db` if one is missing. If the computer has more than one private IPv4 address, supply the Wi-Fi address with `MOBILE_HOST`.
2. Transfer only `.mobile-tls/Kirana-AI-local-ca.cer` to your phone, such as with AirDrop or USB. Install it as a trusted CA for this private app. Keep the `.key` files on the computer. On iPhone, after installing the profile, enable full trust for **Kirana AI Local Store CA** under **Settings → General → About → Certificate Trust Settings**. On Android, look for **Install a certificate → CA certificate** under **Security & privacy → Encryption & credentials**. Device menus vary. [Apple certificate trust](https://support.apple.com/en-us/102390)
3. On the same Wi-Fi, open the HTTPS address printed by the server. On Android Chrome, tap **Install app** or use **Add to home screen → Install**. On iPhone Safari, use **Share → Add to Home Screen** and turn on **Open as Web App**. Open the new icon and sign in with your existing phone and PIN. [Android web apps](https://support.google.com/chrome/answer/9658361) · [iPhone web apps](https://support.apple.com/en-az/guide/iphone/iphea86e5236/26/ios/26)
4. If you have unconfirmed bills on your computer, use **Billing → Transfer draft bills → Export drafts** before switching, then **Import drafts** on the phone. Draft files can contain customer details. Confirmed sales, stock, customer balances, and settings already come from SQLite. Importing a draft skips any bill with the same ID that is already open on the phone or confirmed in the store.

For a deployment with a trusted HTTPS certificate, run the Node server behind the reverse proxy with `NODE_ENV=production` and `APP_ORIGIN` set to its HTTPS origin. Preserve the host header. Phone users can install the app directly from that origin without transferring a local CA certificate.
