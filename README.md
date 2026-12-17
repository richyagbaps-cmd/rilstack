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
- `src/lib/catalog.ts`: products and website content. The public pages read only the
  `ops.public_products` and `ops.public_site` views.

### Prices, the plan and the practice year

Prices are set by the director on the staff Products page. `node scripts/business-plan.ts private/plan.json`
loads the price list, the business plan and a made-up year of trading into the database. It replaces the
practice year and those products' prices and costs. `private/` is never in git, and no cost or plan figure may be
put in this repository. The practice year has its own table and never touches the ledger.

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
