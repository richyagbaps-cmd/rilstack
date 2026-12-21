import assert from "node:assert/strict";
import { before, test } from "node:test";
import { listProducts, saveProduct, saveSite } from "../src/lib/catalog.ts";
import { openLocal, type Database, type Row } from "../src/lib/db.ts";
import { REPORTS, chart, finance, journal, overview } from "../src/lib/finance.ts";
import { hashPassword } from "../src/lib/passwords.ts";
import { ROLES, today, type Role, type User } from "../src/lib/rules.ts";
import { Refused, act, createOrder, getOrder, isMine, listOrders, type Input } from "../src/lib/workflow.ts";

let database: Database;
const people = {} as Record<Role, User>;
const PASSWORD = "correct horse battery";
before(async () => {
  database = await openLocal();
  const hash = await hashPassword(PASSWORD);
  for (const role of Object.keys(ROLES) as Role[]) {
    const [user] = await database.query(
      "insert into ops.users (name, email, password_hash, role) values ($1,$2,$3,$4) returning id, name, email, role",
      [ROLES[role], `${role}@test.local`, hash, role],
    );
    people[role] = user as User;
  }
  await saveProduct(database, people.warehouse, { name: "Rice", unit: "bags" });
  const [rice] = await database.query("select id from ops.products");
  await saveProduct(database, people.accountant, { product_id: rice.id, cost: "600" });
  await database.query("update ops.products set stock = 100000");
});

const ITEMS = JSON.stringify([{ product: "Rice", quantity: "2", unit: "bags", price: "1000" }]);
const ORDER = { customer_name: "Ada", customer_phone: "0800", fulfilment: "pickup", items: ITEMS };
const WAYBILL = { person: "Musa", person_phone: "0801" };
let ref = 0;
const pay = (amount: string): Input => ({ amount, method: "transfer", reference: `R${++ref}`, paid_on: today() });
const no = (promise: Promise<unknown>, pattern: RegExp) =>
  assert.rejects(promise, (e: Error) => e instanceof Refused && pattern.test(e.message));
const run = (who: Role | User, id: string, action: string, input: Input = {}) =>
  act(database, typeof who === "string" ? people[who] : who, id, action, input, { ip: "9.9.9.9", agent: "test" });
const view = async (id: string, user = people.director) => (await getOrder(database, user, id))!;
const onScreen = async (id: string): Promise<Input> => {
  const doc = (await view(id)).docs.at(-1)!;
  return { document_id: doc.id, hash: doc.hash, password: PASSWORD };
};
const balance = async (code: string) => (await chart(database.query)).find((a) => a.code === code)!.balance;
const balances = async (...codes: string[]) => Promise.all(codes.map(balance));
const books = (who: Role, action: string, input: Input) =>
  finance(database, people[who], action, input, async () => {});
/** The change in each account while something happens. */
async function moved(codes: string[], run: () => Promise<unknown>) {
  const start = await balances(...codes);
  await run();
  return (await balances(...codes)).map((b, i) => b - start[i]);
}

async function priced() {
  const id = await createOrder(database, people.marketing_manager, ORDER);
  await run("marketing_manager", id, "accept_items", ORDER);
  await run("director", id, "approve", await onScreen(id));
  return id;
}
async function paid(amount = "2000", note = "") {
  const id = await priced();
  await run("accountant", id, "record_payment", pay(amount));
  await run("accountant", id, "confirm_payment", { note });
  return id;
}
async function released(amount?: string, note?: string) {
  const id = await paid(amount, note);
  await run("accountant", id, "submit_invoice", { bill_to: "Ada" });
  await run("director", id, "sign", await onScreen(id));
  await run("accountant", id, "record_invoice");
  return id;
}
async function gone(id: string) {
  await run("warehouse", id, "load_goods");
  await run("warehouse", id, "submit_waybill", WAYBILL);
  await run("director", id, "sign", await onScreen(id));
  await run("warehouse", id, "release");
  return id;
}

test("a paid order posts itself to the ledger", async () => {
  const change = await moved(["1010", "1100", "2100", "4000", "5000", "1200"], async () => gone(await released()));
  assert.deepEqual(change, [200000, 0, 0, 200000, 120000, -120000]);
});

test("a part-payment needs a note, and the rest is collected later", async () => {
  await no(paid("500"), /Write a note/);
  const id = await released("500", "Pays the rest on Friday");
  assert.equal(await balance("1100"), 150000);
  const owed = (await REPORTS.receivables.run(database.query, { from: "", to: "" })).totals;
  assert.equal(owed?.at(-1), 150000);
  await no(run("accountant", id, "record_payment", pay("1600")), /Only/);
  await run("accountant", id, "record_payment", pay("1500"));
  assert.equal(await balance("1100"), 0);
  // A later payment entered by mistake can be taken back; the confirmed one cannot.
  const [first, second] = (await view(id)).payments;
  await no(run("accountant", id, "void_payment", { payment_id: first.id, note: "x" }), /already confirmed/);
  await run("accountant", id, "void_payment", { payment_id: second.id, note: "x" });
  assert.equal(await balance("1100"), 150000);
  await run("accountant", id, "record_payment", pay("1500"));
});

test("VAT is taken out of the approved total, which does not change", async () => {
  await books("accountant", "settings", { vat_percent: "7.5" });
  const change = await moved(["4000", "2200"], () => released());
  await books("accountant", "settings", { vat_percent: "0" });
  assert.deepEqual(change, [186047, 13953]);
});

test("a refund is asked for, decided on by the director, then paid out", async () => {
  const codes = ["1010", "2100"];
  const start = await balances(...codes);
  const id = await paid();
  await run("accountant", id, "request_refund", { note: "Changed mind" });
  await no(run("accountant", id, "submit_invoice", { bill_to: "Ada" }), /on hold/);
  await no(run("accountant", id, "cancel", { note: "x" }), /cannot cancel/);
  assert.ok(isMine(people.director, (await view(id)).order));
  await run("director", id, "cancel", { note: "Agreed" });
  assert.ok(isMine(people.accountant, (await view(id)).order));
  await no(run("accountant", id, "pay_refund", { amount: "2001", account: "1010" }), /Only/);
  await run("accountant", id, "pay_refund", { amount: "2000", account: "1010" });
  assert.deepEqual(await balances(...codes), start);
  assert.equal((await view(id)).order.refund_due, false);
  await no(run("accountant", id, "pay_refund", { amount: "1", account: "1010" }), /Only/);
});

test("cancelling after the invoice undoes the sale and owes the customer their money", async () => {
  const codes = ["1010", "1100", "2100", "4000"];
  const start = await balances(...codes);
  const id = await released("500", "Part");
  await run("accountant", id, "record_payment", pay("300"));
  await run("director", id, "cancel", { note: "Wrong goods" });
  const end = await balances(...codes);
  assert.deepEqual(end.map((b, i) => b - start[i]), [80000, 0, 80000, 0]);
  await run("accountant", id, "pay_refund", { amount: "800", account: "1010" });
  assert.deepEqual(await balances(...codes), start);
});

test("approved and signed documents are amended as new versions through the same gate", async () => {
  const id = await priced();
  await run("marketing_manager", id, "amend_items", {
    note: "One more bag",
    items: JSON.stringify([{ product: "Rice", quantity: "3", unit: "bags", price: "1000" }]),
  });
  await no(run("accountant", id, "record_payment", pay("2000")), /moved on/);
  await run("director", id, "approve", await onScreen(id));
  await run("accountant", id, "record_payment", pay("3000"));
  await run("accountant", id, "confirm_payment");
  await run("accountant", id, "submit_invoice", { bill_to: "Ada" });
  await run("director", id, "sign", await onScreen(id));
  await run("accountant", id, "amend_invoice", { bill_to: "Ada Foods", note: "Name" });
  await no(run("accountant", id, "record_invoice"), /moved on/);
  await run("director", id, "sign", await onScreen(id));
  const invoices = (await view(id)).docs.filter((d) => d.kind === "invoice");
  assert.deepEqual(invoices.map((d) => [d.version, d.status, d.replaced]), [[1, "signed", true], [2, "signed", false]]);
  assert.equal(JSON.parse(invoices[1].content).total, 300000);
});

test("a stand-in signs at the gates only, and never their own document", async () => {
  const standIn: User = { ...people.accountant, signs: true };
  const id = await createOrder(database, people.field_marketer, ORDER);
  await no(run(standIn, id, "accept_items", ORDER), /role cannot/);
  await run("marketing_manager", id, "accept_items", ORDER);
  await run(standIn, id, "approve", await onScreen(id));
  await run(standIn, id, "record_payment", pay("2000"));
  await run(standIn, id, "confirm_payment");
  await run(standIn, id, "submit_invoice", { bill_to: "Ada" });
  await no(run(standIn, id, "sign", await onScreen(id)), /You prepared/);
  await no(run(standIn, id, "cancel", { note: "x" }), /cannot cancel/);
  const manager: User = { ...people.marketing_manager, signs: true };
  await run(manager, id, "sign", await onScreen(id));
  const [signature] = await database.query("select * from ops.signatures order by signed_at desc limit 1");
  assert.deepEqual([signature.signer_role, signature.ip], ["stand-in", "9.9.9.9"]);
});

test("someone with two roles can do both, and nothing more", async () => {
  const both: User = { ...people.warehouse, extra_roles: ["marketing_officer"] };
  const id = await createOrder(database, both, ORDER);
  assert.equal((await view(id)).order.source, "officer");
  await no(run(both, id, "accept_items", ORDER), /role cannot/);
});

test("the marketing manager sees prices but no payments, invoices or waybills", async () => {
  const id = await gone(await released());
  const seen = await view(id, people.marketing_manager);
  assert.deepEqual([...new Set(seen.docs.map((d) => d.kind))], ["item_list"]);
  assert.equal(seen.payments.length, 0);
  assert.doesNotMatch(JSON.stringify(seen.events), /transfer|₦/);
  for (const role of ["warehouse", "field_marketer", "marketing_officer"] as Role[]) {
    assert.ok((await listOrders(database, people[role])).every((o) => o.total === null), role);
  }
  const found = await listOrders(database, people.director, { q: "%" });
  assert.equal(found.length, 0);
});

test("costs are hidden from the warehouse, and each role changes only its own part", async () => {
  const [rice] = await listProducts(database.query, people.warehouse);
  assert.equal(rice.cost_kobo, null);
  await saveProduct(database, people.warehouse, { product_id: rice.id, availability: "low", cost: "1", public_visible: "on" });
  const [after] = await listProducts(database.query, people.director);
  assert.deepEqual([after.availability, Number(after.cost_kobo), after.public_visible], ["low", 60000, false]);
  assert.deepEqual(await database.query("select * from ops.public_products"), []);
  await no(saveProduct(database, people.field_marketer, { name: "X" }), /cannot/);
  await no(saveSite(database, people.accountant, {}), /Only the director/);
});

const entry = (debit: string, credit: string, date = today()): Input => ({
  date, memo: "Test", lines: JSON.stringify([{ account: "6000", debit }, { account: "1000", credit }]),
});

test("journal entries balance, are never edited, and are reversed instead", async () => {
  await no(books("accountant", "journal", entry("100", "99")), /equal/);
  await no(books("marketing_manager", "journal", entry("100", "100")), /role cannot/);
  await no(books("warehouse", "journal", entry("100", "100")), /role cannot/);
  await books("accountant", "journal", entry("100", "100"));
  assert.equal(await balance("6000"), 10000);
  const [e] = await journal(database.query, { account: "6000" });
  await assert.rejects(database.query("update ops.journal_lines set debit = 5 where debit > 0"), /cannot be/);
  await assert.rejects(database.query("delete from ops.journal_entries"), /cannot be/);
  await assert.rejects(
    database.query("insert into ops.journal_lines (entry_id, account, debit) values ($1,'6000',5)", [e.id]),
    /balance/,
  );
  await books("accountant", "reverse", { entry_id: e.id, note: "Typo" });
  assert.equal(await balance("6000"), 0);
  await no(books("accountant", "reverse", { entry_id: e.id, note: "x" }), /already/);
  await books("director", "ask", { entry_id: e.id, question: "Why?" });
  const [asked] = await journal(database.query, { entry: e.id });
  await books("accountant", "answer", { query_id: asked.queries[0].id, answer: "Typo" });
});

test("a closed month takes no entries until it is reopened with a reason", async () => {
  await no(books("accountant", "close_period", { period: today().slice(0, 7) }), /ended/);
  await books("accountant", "close_period", { period: "2020-01" });
  await no(books("accountant", "journal", entry("1", "1", "2020-01-31")), /closed/);
  await assert.rejects(
    database.query(
      "insert into ops.journal_entries (number, date, memo, source_type, posted_by) values ('X','2020-01-05','x','manual',$1)",
      [people.accountant.id],
    ),
    /closed/,
  );
  await no(books("accountant", "reopen_period", { period: "2020-01" }), /reason/);
  await books("accountant", "reopen_period", { period: "2020-01", note: "Late bill" });
});

test("bills are owed, then paid, and can be voided", async () => {
  const codes = ["6010", "2000", "1010"];
  const start = await balances(...codes);
  const change = (end: number[]) => end.map((b, i) => b - start[i]);
  await books("accountant", "add_bill", { supplier: "Bola", category: "6010", amount: "50", billed_on: today() });
  assert.deepEqual(change(await balances(...codes)), [5000, 5000, 0]);
  const [bill] = await database.query("select id from ops.bills");
  await no(books("accountant", "pay_bill", { bill_id: bill.id, account: "1010", paid_on: today() }), /how it was paid/);
  await no(books("accountant", "pay_bill", { bill_id: bill.id, account: "1010", paid_on: today(), method: "cheque" }), /cheque number/);
  await books("accountant", "pay_bill", { bill_id: bill.id, account: "1010", paid_on: today(), method: "cheque", reference: "000123" });
  assert.deepEqual(change(await balances(...codes)), [5000, 0, -5000]);
  await no(books("accountant", "pay_bill", { bill_id: bill.id, account: "1010", paid_on: today() }), /already paid/);
  await books("accountant", "void_bill", { bill_id: bill.id, note: "Duplicate" });
  assert.deepEqual(change(await balances(...codes)), [0, 0, 0]);
});

test("bank lines are read, matched once, and not imported twice", async () => {
  await books("accountant", "add_bill", {
    supplier: "Fuel", category: "6020", amount: "1234.50", billed_on: today(), account: "1010", method: "transfer",
  });
  const lines = `${today()}, FUEL, STATION, "-1,234.50"\n31/01/2020,Old deposit,7`;
  assert.match(await books("accountant", "import_statement", { account: "1010", lines }), /Imported 2/);
  assert.match(await books("accountant", "import_statement", { account: "1010", lines }), /Imported 0/);
  const rows: Row[] = await database.query("select * from ops.statement_lines order by date desc");
  assert.deepEqual(rows.map((r) => [r.description, Number(r.amount_kobo), !!r.journal_line_id]), [
    ["FUEL, STATION", -123450, true], ["Old deposit", 700, false],
  ]);
  await no(books("accountant", "import_statement", { account: "1010", lines: "31/02/2020,x,5" }), /valid date/);
  await no(books("accountant", "match", { statement_id: rows[1].id, journal_line_id: "1" }), /same amount/);
});

test("every report runs, and the books balance", async () => {
  const range = { from: "2020-01-01", to: today() };
  const out: Record<string, (string | number)[]> = {};
  for (const [name, report] of Object.entries(REPORTS)) out[name] = (await report.run(database.query, range)).totals!;
  assert.equal(out["trial-balance"][1], out["trial-balance"][2]);
  const sheet = await REPORTS["balance-sheet"].run(database.query, range);
  assert.equal(sheet.rows.find((r) => r[0] === "Total assets")![1], sheet.totals![1]);
  const { cards, alerts } = await overview(database.query);
  assert.equal(cards[0][1], out["cash-flow"][1]);
  assert.ok(alerts.some((a) => /not matched/.test(a)));
});
