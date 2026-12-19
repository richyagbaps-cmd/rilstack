# Rick Investments Limited

The company website, built with Next.js and deployed by Vercel from `main`.

- `npm install`
- `npm run dev` to preview at http://localhost:3000
- `npm run build` to check a production build

Company details (name, RC number, contact information) are in `src/app/company.ts`.

## Staff order system (`/staff`)

The rules are in `src/lib/workflow.ts`, the tables in `db/schema.sql`. `npm test` checks them.

Without a database it runs as a test version on your own computer: `npm run dev`, open
http://localhost:3000/staff, pick a role and enter the code in `src/lib/test-mode.ts`.
Test orders are kept in `.data/`. On Vercel it needs a real database, which turns the code off.

To go live, set `ORDERS_DATABASE_URL` to a Postgres connection string (locally for these commands, and in Vercel):

- `npm run staff migrate`
- `npm run staff add "Full Name" name@example.com director`

The director then adds everyone else from the Staff page.

### Where things are

- `src/lib/workflow.ts`: order steps, gates, amendments, refunds, and who can see what.
- `src/lib/ledger.ts`, `src/lib/finance.ts`: the double-entry books, bills, bank matching and reports.
  Orders post themselves. Posted entries are only ever reversed; the database refuses edits,
  unbalanced entries, and anything dated in a closed month.
- `src/lib/people.ts`, `src/lib/commission.ts`: every order belongs to a seller, locked when it is accepted. Commission is
  earned in the same transaction that records the signed invoice, and paid only after the director approves it.
- `src/lib/pivot.ts`: every sales, payment, commission and cash report is one table of facts cut a different way. A sale
  counts on the day its invoice was signed (`orders.sold_on`).
- `src/lib/papers.ts`, `src/lib/pdf.ts`: what can be downloaded as a PDF, with the same limits as the screen.
- `src/lib/bank-import.ts`: bank statements wait as drafts until a person has checked every line.
- `src/lib/history.ts`, `src/lib/history-post.ts`: records from before the app, checked row by row, put in the books in one
  transaction, and undone in one. Their documents are marked `migration` and never claim that a person signed.
- `src/app/staff/read-picture.ts`, `public/ocr/`: photos and scans are read in the browser with Tesseract (Apache 2.0).
  The picture never leaves the device; only the words are sent.
- `src/lib/catalog.ts`: products and website content. The public pages read only the
  `ops.public_products` and `ops.public_site` views.

### Prices, the plan and the practice year

Each product has one price, the same on the website, on orders and in reports. The warehouse, the marketing manager
and the director can change it on the staff Products page. `node scripts/business-plan.ts private/plan.json`
loads the price list, the business plan and a made-up year of trading into the database. It replaces the
practice year and those products' prices and costs. `private/` is never in git, and no cost or plan figure may be
put in this repository. The practice year has its own table and never touches the ledger.

### Rick Books, the offline copy

The "Rick Books" icon on the office computer runs `scripts/rick-books.ts`: the same staff app at
http://localhost:3210 with its own copy of the books in `%USERPROFILE%\RickBooks`, and an AI (llama.cpp and a
small model, in `RickBooks\ai`) that also runs there. It answers only on this computer.

- `src/lib/statement.ts` reads bank statements (PDF, Excel, CSV) and checks them against their running balance.
- `src/lib/assistant.ts` suggests what each line was for. The AI only chooses an account or understands a
  sentence. Amounts, dates and totals never come from it, and a person approves every entry.
- `src/lib/offline.ts` notes every change made offline. `src/lib/sync.ts` puts them into the live books, each
  action whole or not at all and only once, then takes a fresh copy. An action that clashes with something done
  online is not sent, and is listed on the screen to be done again. Offline numbers look like `JNL-L-00001`.
- Offline login needs only the password, because phone keys never leave the live database. Anyone with this
  computer has the copy, so keep Windows locked.

After changing the code, rebuild it with `RICK_OFFLINE=build npx next build`.

### Backups

Windows Task Scheduler runs `scripts/backup.ps1` at 21:00 every night on the office computer ("Rick
Investments backup"), or as soon as the computer is next on. Copies and `log.txt` are in
`%USERPROFILE%\RickBackups`: the last 30 days, and the first of every month. The finance page warns the
director when none has been saved for 2 days. Copies hold customer details, so keep them private.

To restore, set `ORDERS_DATABASE_URL` to a new, empty database and run
`node scripts/backup.ts restore <file>`. Everyone then sets up their phone codes again.

### Security

- Logging in takes a password and a six-digit code from a phone app. Each recovery code works once.
- Five wrong attempts lock an account for 15 minutes; 30 from one connection block that connection.
- Temporary passwords must be replaced at first login. Sessions end after an hour idle, or 12 hours.
- Logins and account changes are recorded permanently and shown to the director on the Staff page.
- A director who loses both phone and recovery codes: `npm run staff reset name@example.com`.

After changing `db/schema.sql`, run `npm run staff migrate` against the live database before deploying.
