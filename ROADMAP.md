# ROADMAP: Galmee Wholesale

## M-next: Tier 1 close-out (receipts)

- [x] Receipt layout (58 mm, EN/AM) for credit sale
- [x] Receipt for repayment + reprint from statement
- [x] Gapless receipt numbers per business (WS- for credit sales, WR- for repayments), same number on reprint
- [x] Telegram receipt: "Send to Telegram" under every credit sale and repayment receipt, in the shop's message language, up to 3 sends; when the shop is not connected it says how to invite it

## M-after: Tier 2 and 3

- [x] Incoming payments review list: Telebirr, CBE Birr and bank payments seen by the shop phone, each shown with the open credit sale it fits (exact / several / none)
- [ ] Confirm a matched incoming payment in one tap (and undo). The buttons are ready and appear once the change is in the database
- [x] Weekly balance SMS: SQL generator that writes notifications rows (one scheduled query), off until the owner switches it on (SMS page, with next Monday's preview); per-shop language and "no SMS" on the shop page
- [x] Simple stock: item qty in/out screens on core tables (RPC path)
- [x] Daily cash report screen
- [x] Offline queue for the credit sale + repayment with client_ref
- [x] Sync status indicator
- [x] Retail/wholesale dual price on item + per-customer flag: wholesale price on each item, wholesale buyers marked on the customer page, credit sales to them use the wholesale price (owner and manager)
- [x] Turning on the Monday SMS asks the owner to type the number of shops it will reach (shown with the message preview); the server checks the number again, so a stale screen cannot switch it on
- [x] Suggested credit ceiling on the shop page and the credit sale screen: what the shop repays in a month from this business's own book (median repayment x 30 / median days to repay, last 6 months, at least 90 days of history and 3 repayments), with the reason underneath, and a note on the credit sale when it would take the shop above it; it informs, the credit limit stays the stop
- [x] Staff can sell at the wholesale price too, to the shops the owner marked and only at the price the owner set
- [x] Evening owner Telegram summary (owner connects Telegram from the app; summary at 20:30)
- [x] Message times on the Telegram page: quiet hours (start 19:00-23:00, end 06:00-08:00) and the holidays the business keeps (Orthodox, Muslim, both or none); owners and managers change them, everyone else sees them
- [x] Staff invite + per-staff collections view
- [x] Per-staff takings over any period on the reports screen (week, Ethiopian month, picked dates), staff see their own line
- [x] Excel/CSV import of customers (name, phone, credit limit) with a preview of added and skipped lines
- [x] Opening balances for imported customers (export everything: done)
  - Credit notebook by photo on `/customers/notebook` (owner and manager): photograph each page, check every line beside the photo, then confirm; balances land on existing shops (matched by phone, else exact name) or new ones. Screens done; pages are read once a reading key is set on the hosting, until then they are saved and wait
  - Type opening balances one by one on `/customers/opening` (name, phone, balance, Enter, next; safe to retry)
- [x] Invite a shop to Telegram from its page (one-time QR, link or printed 58 mm slip), see and stop the connection
- [x] Send a shop its statement on Telegram: owner or manager presses Send on the shop page once the shop is connected; the shop gets its last entries and balance in its own language (at most 3 a day)
- [x] Pays-back grade per shop (A / B / C / New, from this business's own book, never blocks a sale) on the shop page, the credit sale, the customer list and the collection round
- [x] Promise to pay: log a promised day (and amount) on a shop's debt; kept / broken worked out from real repayments
- [x] Broken and due-today promises as their own list on the Overdue screen
- [x] Collection round on the Overdue screen: promises due today on top, broken promises flagged, then the oldest debts; shops that promised a later day listed after
- [x] Load-out sheet for the driver (Reports → Load-out sheet): any day's sales to shops as one page, what to load on the truck (summed, with how many shops take it) and one block per shop in order-taken order with its lines, amount, what is left to collect and a line to sign; prints on A4 or the phone
- [x] Price list for shops (Items → Price list): every priced item by name with its price and the wholesale price where set, in-stock only or all, printable or sent as a photo, in the screen language
- [x] Report "Sales by item" for owners and managers: quantity and money per item for any period, with the margin at today's cost (marked as an estimate), CSV and 80 mm print like the other reports
- [x] Report "Sales by shop": per shop for any period, number of sales, bought, paid at the sale and given on credit, biggest buyers first
- [x] Reorder list for the supplier trip (Items → Reorder list): items at or under their reorder level or that will not last two more weeks, out of stock first, with what is left, two weeks of sales, a suggested quantity above a blank, and the money needed at today's cost for owners and managers; printable

## M0: Foundation (shared pattern for all Galmee products)

- [x] Next.js App Router + TS + Tailwind + shadcn/ui scaffold; `npm run build` passes
- [x] PWA manifest, icons, offline shell; installs from Android Chrome
- [x] Supabase client (`@supabase/ssr`) with `.env.example` values; middleware session refresh
- [x] Auth: sign up, log in, log out; after first signup call `create_tenant` (vertical `wholesale`)
- [x] next-intl with `am`, `om`, `en`; language switcher; Ethiopic-friendly font (Noto Sans Ethiopic)
- [x] Ethiopian calendar date display helper + tests
- [x] App shell: bottom navigation on mobile, sidebar on desktop, tenant name and logo
- [x] Staff management (owner only): invite staff, set role
- [x] Generated Supabase TypeScript types committed

## M1: Core screens

- [x] Customers: list, search by name/phone, detail with balance
- [x] Items and stock (if this product uses stock): list, add, receive stock
- [x] Payments and credit: record payment, credit statement
- [x] Reports: today / this week / this Ethiopian month; export CSV
- [x] Offline queue for the main money action with sync status indicator

## M-polish: shop-floor details

- [x] Share a shop's statement from the phone's share menu (Telegram, WhatsApp, SMS, or copy): balance and the last 5 entries with Ethiopian dates, in the shop's message language; works before the bot or SMS credit are set up, and the app sends nothing by itself
- [x] Payment promise day picked in the Ethiopian calendar (day, month, year) instead of a Gregorian date box, next to the quick 1/3/7-day buttons; a day outside today..90 days says so before saving
- [x] Credit sale pay-back day also picked in the Ethiopian calendar: "Add a pay-back day" (a week ahead to start), change day/month/year, or remove it
- [x] Daily cash report: jump to any day picked in the Ethiopian calendar (a day after today is flagged)

## M-items: every item has its own page

- [x] Item page (tap a name in the item list): in stock, selling and wholesale price with what each one earns on the last buying cost (a price below cost is red), deliveries still in stock in the order they are sold, the last 30 stock changes with who and which shop, and past price changes
- [x] Edit an item: names, unit, selling price, cost, warning level; shows the earning while typing; the unit is fixed while there is stock; a refused save keeps what was typed (also for a new item)
- [x] Correct the count of a delivery, up or down; refused when a sale changed the stock meanwhile
- [x] Hide an item no longer sold (only at zero stock) and show it again from "Hidden items"
- [x] Long lists are read completely: price list, reorder list, load-out sheet, imports and the sales, repayment and ageing reports now read past the first 1000 rows
- [x] Price check (Items → Lists and tools): selling and wholesale prices below the last delivery's cost, under 3% above it, or missing, worst first; a suggested price from the business's own usual markup in one tap, saved on the spot
- [x] Count the store (Items → Lists and tools): search an item and type what is there for each delivery, with the book's number hidden until the end; differences listed with their money before anything is saved; the count survives closing the page for three days; a delivery sold from meanwhile is asked again
- [x] Not selling: items in stock with no sale for 30, 60 or 90 days, most money first, with the total sitting in them; new deliveries are not counted
- [x] Right after a delivery: say when the selling or wholesale price no longer covers what was just paid, with a link to fix it
- [x] What the sales earned (Reports, owners and managers): per Ethiopian month, sales minus what those exact deliveries cost, goods lost by reason, and the items sold at a loss

## M2: Galmee Wholesale features

- [x] Customers sorted by amount owed (from `customer_balances`)
- [x] Customer statement: every debt and repayment with running balance
- [x] Quick 'give on credit' sale using `record_sale` with paid < total
- [x] Repayment entry using `record_repayment`
- [x] Overdue list with ageing buckets 0-30 / 31-60 / 60+ days
- [x] Stock in/out and daily cash report
- [x] Block a credit sale above the customer's `credit_limit` unless the owner overrides (log the override)
- [x] Ageing buckets as a SQL view with security_invoker
- Retail vs wholesale price: simplified to a second price on each item plus a per-customer "wholesale price" flag (see M-after); full price-list and customer-group tables only if clients ask for more than two prices

## M3: Notifications

- [ ] Weekly SMS to each customer with balance due
- [x] Evening Telegram to owner: total owed, today's collections
- [x] Edge Function reads the `notifications` queue and sends the Telegram messages, every minute
- [ ] The same queue sends SMS (needs the key of the SMS service)

## M4: Demo ready

- [x] Demo tenant "Galmee Wholesale Demo" with data: 60 items (sugar, oil, flour, soap, etc.), 25 shop customers with realistic debts
- [x] Demo login documented in the decision log for Alpha (password set by Alpha, never committed)
- [x] The main action works in airplane mode: the screen opens cold from its kept copy, a repayment waits on the phone and is recorded once when the internet is back (checked in a real browser at phone size with the network cut)
  - Checked in a 360 px phone browser on the production build: the shop's repay and sell pages open from the phone's copy with the network off, a repayment and a credit sale are kept on the phone (sync chip shows 2), and with the network back each is sent once with its own reference. Still to do on a real phone against the live demo
- [x] Reset the demo business to its scripted start before a visit (owner of the demo business only, on the export page; 60 items, 25 shops owing 212,400 birr across all three ageing buckets, one shop over its limit, one promise due today).
- [ ] Amharic and Afaan Oromo text reviewed list in the decision log for Alpha (native speaker)

## M5: Client ready

- [x] Receipt printing (58/80 mm thermal) and Telegram receipt
- [x] Data import from Excel/CSV (customers; items with prices and opening stock)
- [x] Export all tenant data to Excel (CSV for Excel: customers, credit book, payments, sales, items)
- [x] Error monitoring hook (Sentry, DSN via env): server errors and screens that crash in the browser, route pattern only, nothing sent while the DSN is unset
- [x] README: setup, env vars, deploy steps

## Q: Quality and security baseline (do these inside M0 and M1, not after)

- [x] `docs/DESIGN.md` written per the frontend guidelines (palette, type with Ethiopic support, layout wireframes, reviewed against generic defaults)
- [x] Tailwind theme tokens and `next/font` fonts from DESIGN.md
- [x] `server-only` Data Access Layer in `src/server/dal/`; every Server Action validates with zod and re-checks auth + role
- [x] Security headers and CSP with nonce (the security guidelines section 5)
- [x] Cross-tenant RLS test extended to this product's tables and passing
- [x] Playwright screenshot script for 360 px and 1280 px
- [x] `npm audit` clean, Dependabot active
- [x] Self-audit (the security guidelines section 9) recorded in the dev log
- [x] Password asked again for sensitive changes when it was last typed more than 15 minutes ago: staff roles, deactivating, and the bulk CSV downloads (checked on the server from the sign-in time in the session token)
- [x] Log out on a shared phone leaves no saved shop pages behind (and waits while records are still queued)
- [x] Public "Your data and Galmee" page (`/trust`, am/om/en): whose data it is, who sees it, history that cannot be edited, selling without network, leaving with your data, how to report a problem; each sentence is shown only when the feature behind it has shipped here (claims checklist checked by tests). `/.well-known/security.txt`; link on the welcome, login and sign-up pages
- [x] Screen theme: Light, Dark or follow the phone (at the end of the customer list on a phone, in the side bar on wide screens); kept per browser and painted by the server, so there is no flash; the jerrycan band keeps its yellow with dark text in both themes; dark colours pass WCAG AA (contrast tests, and axe in both themes in the screenshots script)
- [x] The phone's address bar follows the chosen screen theme (the header colour in light and in dark, both with media queries when following the phone)

## M6: Running the business

- [x] Subscription page for owner and manager: plan, state, price and the payments sent, and a note under the header on every screen when a payment is due. Payment steps show once `GALMEE_PAY_TO` is set
- [x] The sync sign can be read on the phone's dark header; the same Oromo month names on every screen
- [x] The month as an Excel file for the accountant: totals, each day, each item with what it earned, each shop
- [x] On a shop's page: what it buys most, how often it comes, and what it has not bought lately
- [x] Sell the same as last time: start a shop's credit sale from its previous one
- [x] Shops that stopped coming: regular buyers away for more than twice their usual time, biggest first, with a call button and what they owe

## M7: Corrections and hard days

- [x] An unpaid business is read-only everywhere: the credit sale, repayment and customer forms say why, and records that waited offline are kept and sent once it is paid
- [x] Correct a customer: name, phone, credit limit and a note only the staff see; a phone number already in the book is refused with a link to that customer
- [x] A record that does not exist shows a clear page inside the app, with the navigation still there
- [x] Take a sale back, all of it or some lines: off the shop's debt first, the rest paid back, stock back in the store.
- [x] What came back is not counted as bought: the reorder list, a shop's usual items and buying rhythm, the quiet shops and "same as last time"
- [x] Every item can be sold, however many there are (the sale offered only the first 300), with a search on the sale; the item, shop and overdue lists read everything and say when only the first rows are shown
- [x] Take back a repayment written down by mistake (owner and managers), with a reason: the shop owes it again since the same day, the statement shows both lines struck through, and cash, promises, overdue list and grades act as if it never was
- [x] Print the list of shops that stopped coming, for the seller who visits them
- [x] Change many prices at once: type them or move all (or the ones searched for) by a percentage, with a warning under cost; a price changed elsewhere meanwhile is left alone

## M-offline: a phone that opens anywhere, and a phone that is shared

- [x] Every screen a person opened by tapping also opens without a network, with its scripts, and so do the ten shops at the top of the list, with their sale and payment screens, even if nobody opened them; until now only a screen loaded whole was kept, so a tapped one could answer "no internet" during a power cut
- [x] Log out removes the kept screens from the phone, also those of anyone who was logged in there before, and waits until everything recorded without a network is sent, so it never goes out under the next person's name
- [x] Two sales to the same shop typed without a network are two sales: each gets its own reference on the phone. The reference used to be part of the kept screen, so the second one was taken for the first sent twice and was lost
- [x] A broken connection never throws away what was typed in a form: the text stays, and the screen says whether it was sent or may already be saved

## M-counter: a sale to anybody

- [x] Cash sale: goods sold to a buyer who is not in the book leave the stock and count in the day's cash, with a receipt, the change to give back, a list on the daily cash screen and a take-back; it works without a network and is recorded once
- [x] A sale being typed is remembered on the phone for half a day (a call, another screen, an empty battery); one that was sent without an answer says so and cannot be recorded twice
- [x] The way of paying stays as chosen when a credit sale is refused; it went back to cash without a word
- [x] A cash sale prints a numbered receipt like a credit sale
- [x] Where your money is: goods in the store at what they cost and what the shops owe, side by side, with what the goods sell for, goods past their day, goods without a cost and the items that hold most money (owner and managers)
- [x] What you owe: suppliers with what was taken on credit and what was paid, whom to pay first, a delivery taken on credit goes in both books at once, late bills, and a wrong line struck out with a reason; also counted under "Where your money is" (owner and managers only)
- [x] Sales by shop takes off what was brought back: bought, brought back, kept and left on credit, per shop; a cash sale has a name in the sales list instead of an empty place
- [x] A price agreed with the buyer: owner and managers can type another price for one line of a credit or cash sale, with a warning when it is below what the goods cost; staff sell at the list price

## M-reach: shops hear from you without a paid service

- [x] Reminders to shops from the seller's own phone: who promised to pay today or tomorrow, who broke the promise, who owes longest, each written in that shop's language with the promised sum and day; the list remembers who was written to and leaves out who asked for no messages
- [x] A credit sale or a payment as a text message or shared, with the goods, in the shop's language
- [x] Amounts with a comma are read the way they were meant (1,250 and 12,5) in every form
- [x] Getting ready for a feast: five weeks before each holiday a list of what sold around it last year, less what is in the store now, with what the missing goods cost, to print for the supplier (owner and managers)
- [x] A shop's statement on paper to go through together and sign: what was owed before, every sale, return and payment with what was left, for 30 or 90 days or the whole book

## M-drawer: money that leaves the drawer without a sale

- [x] Expenses, what the owner took, what went to the bank and change put in are written down when they happen; a wrong one is struck out with a reason; expenses of the month by kind for owner and manager
- [x] The cash of the day takes them off in one figure and says how it was worked out; in the month workbook as well
- [x] Cash paid to suppliers that day is named beside the drawer, so a count that is short by it is understood

## M-packs: bought by the carton, also sold by the piece

- [x] The owner says once how many pieces are in a carton; when the pieces run short during a sale, a carton is opened from there and the sale goes on. The pieces carry the carton's cost to the cent and its expiry day, an opening is neither a sale nor a loss, and a wrong one is taken back

## M-files: the whole business in the downloads

- [x] The supplier book and the money out of the drawer as files, wrong lines with their reason, and the number printed on the receipt in the files of sales and returns
- [x] Proforma (from a shop's page or the price list): the price offer an office, school or shop asks for before it buys, with the store's own prices or the shop's wholesale prices, VAT and how long it is valid, on A4 or as a text
- [x] Printed lists, statements and reports have margins and only the paper on them; only a receipt goes to the edge of its roll
