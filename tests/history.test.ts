import assert from "node:assert/strict";
import { before, test } from "node:test";
import { commissionOwed } from "../src/lib/commission.ts";
import { openLocal, type Database } from "../src/lib/db.ts";
import { REPORTS, chart, finance } from "../src/lib/finance.ts";
import { confirmHistory, undoHistory } from "../src/lib/history-post.ts";
import { NO_CHOICES, check, readHistory, saveHistory, startHistory, toSheet, type Choices, type Sheet } from "../src/lib/history.ts";
import { gridOf, type Print } from "../src/lib/pages.ts";
import { ROLES, type Role, type User } from "../src/lib/rules.ts";
import { Refused, act, documentHash, getOrder, listOrders } from "../src/lib/workflow.ts";

let database: Database;
const people = {} as Record<Role, User>;
before(async () => {
  database = await openLocal();
  for (const role of Object.keys(ROLES) as Role[]) {
    const [user] = await database.query(
      "insert into ops.users (name, email, password_hash, role) values ($1,$2,'-',$3) returning id, name, email, role", [ROLES[role], `${role}@test.local`, role],
    );
    people[role] = user as User;
  }
  await database.query("insert into ops.products (name, unit, cost_kobo, price_kobo, stock) values ('Stockfish','bag',5000000,9000000,100000)");
});
const no = (promise: Promise<unknown>, pattern: RegExp) => assert.rejects(promise, (e: Error) => e instanceof Refused && pattern.test(e.message));
const bytes = (text: string) => new TextEncoder().encode(text);
const balances = async () => Object.fromEntries((await chart(database.query)).map((a) => [a.code, a.balance]));

const SALES = `Rick Investments sales 2024
Txn No,Date,Customer,Product,Qty,Unit,Unit Price,Total,Seller,Payment Method,Bank Account,Payment Ref
1,03/01/2024,Grace Import-Export,Stockfish,2,bag,"100,000","200,000.00",Tunde Bello,Transfer,GTBank,TRF9
2,05/01/2024,Obi Retail,Hake,10,carton,"30,000","300,000",marketer,Cash,,
2,05/01/2024,Obi Retail,Stockfish,1,bag,"90,000","90,000",marketer,Cash,,
3,02/02/2024,Grace Import-Export,Hake,1,carton,"31,000","31,000",Tunde Bello,Transfer,GTBank,TRF9
,,,,,,TOTAL,"621,000",,,,`;
const PAYMENTS = `Date,Payee,Amount,Method,Cheque No,Reference,Category,Account,Details
04/01/2024,Lofoten Export,"150,000",Cheque,000451,,Cost of goods,GTBank,Stockfish shipment
31/01/2024,Landlord,"50,000",Transfer,,NIP77,Rent,GTBank,January`;

async function sheets(): Promise<Sheet[]> {
  const [sales] = await readHistory(bytes(SALES));
  const [payments] = await readHistory(bytes(PAYMENTS));
  return [sales, payments];
}
const choices = (more: Partial<Choices> = {}): Choices => ({
  ...NO_CHOICES, receipts: "inside", sellers: { "tunde bello": "new" }, products: { hake: "new" }, accounts: { gtbank: "1010" }, opening: { "1000": "0", "1010": "500,000" }, ...more,
});

test("columns and kinds are worked out from the headings, and totals are left out", async () => {
  const [sales, payments] = await sheets();
  assert.equal(sales.kind, "sales");
  assert.equal(payments.kind, "payments");
  const has = (s: Sheet, field: string) => s.headers[s.columns[field]];
  assert.deepEqual(["ref", "date", "customer", "product", "quantity", "unit", "price", "total", "seller", "method", "account", "reference"].map((f) => has(sales, f)), [
    "Txn No", "Date", "Customer", "Product", "Qty", "Unit", "Unit Price", "Total", "Seller", "Payment Method", "Bank Account", "Payment Ref",
  ]);
  assert.deepEqual(["cheque", "reference", "category", "account", "details"].map((f) => has(payments, f)), ["Cheque No", "Reference", "Category", "Account", "Details"]);
  assert.deepEqual(sales.off, [4]);
});

test("everything missing or wrong is named, and blocks the import", async () => {
  const [sales] = await sheets();
  sales.rows[0][8] = "";
  sales.rows[1][7] = "299,000";
  sales.rows[3][1] = "02/02/2999";
  const found = await check(database.query, [sales], NO_CHOICES);
  assert.deepEqual(found.problems.map((p) => [p.row, p.field]), [[0, "seller"], [1, "total"], [3, "date"]]);
  assert.match(found.problems[2].text, /has not happened yet/);
  assert.ok(!found.ready);
  const blank = await check(database.query, await sheets(), NO_CHOICES);
  for (const words of [/customers' payments/, /who Tunde Bello is/, /product Hake is/, /account GTBank is/]) assert.ok(blank.ask.some((a) => words.test(a)), String(words));
  const opening = await check(database.query, await sheets(), choices({ opening: {} }));
  assert.match(opening.ask[0], /Enter what was in .* at the end of 2024-01-02/);
  const stock = toSheet("Stock card", [["Date", "Day", "Type", "Customer / Shipment / Note", "Qty Out", "Reference"], ["08-Jun-2024", "Sat", "Sold", "Grace", "34", "Txn #1589"]]);
  const card = await check(database.query, [{ ...stock, kind: "sales" }], NO_CHOICES);
  assert.ok(card.problems.length > 0 && !card.ready, "a stock card has no prices or sellers, so it cannot be a sales record");
});

let importId = "";
let start: Record<string, number> = {};
test("a whole year goes in at once: sales, payments, commission, signatures and opening balances", async () => {
  start = await balances();
  importId = await startHistory(database.query, people.accountant, "2024.csv", await sheets());
  await no(confirmHistory(database, people.accountant, importId, async () => {}), /./);
  await saveHistory(database, importId, { edits: [], off: {}, kinds: {}, columns: {}, choices: choices() });
  const logged: string[] = [];
  await confirmHistory(database, people.accountant, importId, async (_q, event) => logged.push(event));
  assert.match(logged[0], /3 sales worth ₦621,000\.00, 2 payments of ₦200,000\.00, commission ₦6,210\.00/);

  const now = await balances();
  const moved = (code: string) => now[code] - start[code];
  assert.equal(moved("4000"), 62100000);
  assert.equal(moved("1100"), 0);
  assert.equal(moved("1000"), 39000000);
  assert.equal(moved("1010"), 50000000 + 23100000 - 20000000);
  assert.equal(moved("2300"), 621000, "marketers earn 1%");
  assert.equal(moved("5000"), 15000000, "three bags of stockfish at their cost");
  const trial = await REPORTS["trial-balance"].run(database.query, { from: "2024-01-01", to: "2024-12-31" });
  assert.equal(trial.totals![1], trial.totals![2]);
  const profit = await REPORTS["profit-loss"].run(database.query, { from: "2024-01-01", to: "2024-01-31" });
  assert.equal(profit.rows.find((r) => r[0] === "Total income")![1], 59000000, "sales are dated when they happened");

  const owed = await commissionOwed(database.query, 2024);
  assert.deepEqual(owed.map((p) => [p.name, p.owed, p.historical]), [["Marketer", 390000, false], ["Tunde Bello", 231000, true]]);

  const orders = (await listOrders(database, people.director)).filter((o) => o.status === "completed");
  assert.equal(orders.length, 3);
  const { docs, events, order, payments } = (await getOrder(database, people.director, orders.find((o) => o.total === 39000000)!.id))!;
  assert.equal(events.length, 9);
  assert.equal(order.attributed_to, people.field_marketer.id);
  assert.equal(payments.length, 1);
  const invoice = docs.find((d) => d.kind === "invoice")!;
  assert.deepEqual([invoice.auth_method, invoice.signer_name], ["migration", "system:migration"]);
  assert.equal(documentHash("invoice", invoice.number, 1, invoice.content), invoice.hash);
  const cheques = await REPORTS.cheques.run(database.query, { from: "2024-01-01", to: "2024-12-31" });
  assert.deepEqual([cheques.rows[0][1], cheques.rows[0][4]], ["000451", "Issued, not cleared"]);
  // Past sellers can never log in.
  const [tunde] = await database.query("select active, historical from ops.users where name = 'Tunde Bello'");
  assert.deepEqual(tunde, { active: false, historical: true });
});

test("the same document cannot go in twice", async () => {
  const again = await check(database.query, await sheets(), choices());
  assert.equal(again.problems.filter((p) => /already in the app/.test(p.text)).length, 5);
  await no(confirmHistory(database, people.accountant, importId, async () => {}), /already been decided/);
});

test("a later order still needs the director's own signature", async () => {
  const [done] = (await listOrders(database, people.director)).filter((o) => o.status === "completed");
  await no(act(database, people.director, done.id, "cancel", { note: "x" }), /cannot cancel/);
  const signatures = await database.query("select distinct auth_method from ops.signatures");
  assert.deepEqual(signatures, [{ auth_method: "migration" }]);
});

test("undoing takes everything back out, and the document can go in again", async () => {
  await finance(database, people.accountant, "close_period", { period: "2024-02" }, async () => {});
  await no(undoHistory(database, people.director, importId, "Wrong file", async () => {}), /2024-02 are closed/);
  await finance(database, people.accountant, "reopen_period", { period: "2024-02", note: "undo" }, async () => {});
  await undoHistory(database, people.director, importId, "Wrong file", async () => {});
  assert.deepEqual(await balances(), start);
  const profit = await REPORTS["profit-loss"].run(database.query, { from: "2024-01-01", to: "2024-01-31" });
  assert.equal(profit.totals![1], 0, "the year itself is empty again");
  assert.deepEqual((await commissionOwed(database.query, 2024)).map((p) => p.owed), [0, 0]);
  assert.equal((await listOrders(database, people.director)).length, 0);
  assert.equal((await database.query("select 1 from ops.sales_facts")).length, 0);
  assert.equal((await REPORTS["customer-statement"].run(database.query, { from: "2024-01-01", to: "2024-12-31", who: "Obi Retail" })).totals!.at(-1), 0);
  await no(undoHistory(database, people.director, importId, "Again", async () => {}), /Only an import/);
  const found = await check(database.query, await sheets(), choices({ sellers: {}, products: {} }));
  assert.equal(found.ready, true, [...found.ask, ...found.problems.map((p) => p.text)].join("; "));
});

test("separate receipts settle the oldest sales first, and too much is refused", async () => {
  const [sales] = await sheets();
  const receipts = toSheet("Receipts", [["Date", "Customer", "Amount", "Method", "Account"], ["10/01/2024", "Grace Import-Export", "210,000", "Transfer", "GTBank"], ["10/01/2024", "Obi Retail", "400,000", "Cash", ""]]);
  const found = await check(database.query, [sales, receipts], choices({ receipts: "separate" }));
  assert.deepEqual(found.settled.filter((s) => s.order.customer.startsWith("Grace")).map((s) => s.amount), [20000000, 1000000]);
  assert.match(found.problems[0].text, /₦10,000\.00 of this is more than Obi Retail bought/);
});

test("two thousand sales go in within one transaction", async () => {
  const days = (i: number) => new Date(Date.UTC(2023, 0, 1 + (i % 360))).toISOString().slice(0, 10);
  const rows = Array.from({ length: 2000 }, (_, i) => [String(i + 1), days(i), `Customer ${i % 40}`, "Stockfish", "2", "bag", "90000", "180000", "Marketer", "Transfer", "GTBank", `R${i}`]);
  const sheet = toSheet("Sales", [["Sale No", "Date", "Customer", "Product", "Qty", "Unit", "Unit Price", "Total", "Seller", "Method", "Account", "Payment Ref"], ...rows]);
  const id = await startHistory(database.query, people.accountant, "2023.xlsx", [sheet]);
  await saveHistory(database, id, { edits: [], off: {}, kinds: {}, columns: {}, choices: choices({ opening: { "1010": "-1,000" } }) });
  const before = Date.now();
  await confirmHistory(database, people.accountant, id, async () => {});
  const seconds = (Date.now() - before) / 1000;
  assert.ok(seconds < 60, `took ${seconds} s`);
  assert.equal((await database.query("select sum(amount)::text as n from ops.sales_facts"))[0].n, String(2000 * 18000000));
  await undoHistory(database, people.director, id, "Only a test", async () => {});
});

test("a printed table is put back into its columns", () => {
  const line = (...pieces: [string, number, number][]): Print => ({ page: 1, down: 0, tall: 10, pieces: pieces.map(([text, from, to]) => ({ text, from, to })) });
  const grid = gridOf([line(["Sales 2024", 0, 50]), line(["Date", 0, 20], ["Customer", 60, 100], ["Total", 200, 220]), line(["01/01/2024", 0, 40], ["Ada", 60, 75], ["1,000.00", 180, 220]), line(["02/01/2024", 0, 40], ["5.00", 200, 220])], /date|customer|total/i);
  assert.deepEqual(grid, [["Date", "Customer", "Total"], ["01/01/2024", "Ada", "1,000.00"], ["02/01/2024", "", "5.00"]]);
});
