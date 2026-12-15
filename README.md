# Rick Investments Limited

The company website, built with Next.js and deployed by Vercel from `main`.

- `npm install`
- `npm run dev` to preview at http://localhost:3000
- `npm run build` to check a production build

Company details (name, RC number, contact information) are in `src/app/company.ts`.

## Staff order system (`/staff`)

The rules are in `src/lib/workflow.ts`, the tables in `db/schema.sql`. `npm test` checks them.

Try it locally (uses a test database in `.data/`; stop the dev server before running staff commands):

- `npm run staff demo` creates one test account per role
- `npm run dev`, then open http://localhost:3000/staff

To go live, set `ORDERS_DATABASE_URL` to a Postgres connection string (locally for these commands, and in Vercel):

- `npm run staff migrate`
- `npm run staff add "Full Name" name@example.com director`

The director then adds everyone else from the Staff page.
