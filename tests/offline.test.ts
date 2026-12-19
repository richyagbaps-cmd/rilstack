import assert from "node:assert/strict";
import { before, test } from "node:test";
import { openLocal, type Database, type Row } from "../src/lib/db.ts";
import { finance } from "../src/lib/finance.ts";
import { prepareOffline } from "../src/lib/offline.ts";
import type { User } from "../src/lib/rules.ts";
import { Unmapped, fromPage, fromRows, readDay, readMoney, readStatement, splitCsv } from "../src/lib/statement.ts";
import { copyLive, deliver, parcel, settle } from "../src/lib/sync.ts";

// ---------- statements ----------

test("dates and amounts are read the way banks here write them", () => {
  for (const d of ["05/03/2026", "5-Mar-2026", "05 Mar 26", "2026-03-05", "05-MAR-26 10:33:12", "05 March, 2026"]) {
    assert.equal(readDay(d)?.on, "2026-03-05", d);
  }
  assert.equal(readDay("31/02/2026"), null);
  assert.equal(readDay("05/03/2026 TRF to Musa")?.rest, "TRF to Musa");
  assert.deepEqual(["1,250.50", "-1,250.50", "(1,250.50)", "₦1,250.5", "1,250.50 DR", "1250.50CR", "abc", "12/3"].map(readMoney),
    [125050, -125050, -125050, 125050, -125050, 125050, null, null]);
});

const CSV = `First Example Bank,,,,,
Account: 0123456789,,,,,
Trans Date,Value Date,Narration,Debit,Credit,Balance
Opening Balance,,,,,"100,000.00"
01/02/2026,01/02/2026,"NIP TRF TO MUSA, DIESEL","25,000.00",,"75,000.00"
02/02/2026,02/02/2026,SMS ALERT CHARGE,52.50,,"74,947.50"
02/02/2026,02/02/2026,NIP FROM ADA FOODS,,"400,000.00","474,947.50"
`;
test("a CSV statement is read and checked against its own balances", async () => {
  const s = await readStatement("a.csv", new TextEncoder().encode(CSV));
  assert.deepEqual(s.lines.map((l) => [l.on, l.amount]), [["2026-02-01", -2500000], ["2026-02-02", -5250], ["2026-02-02", 40000000]]);
  assert.equal(s.lines[0].description, "NIP TRF TO MUSA, DIESEL");
  assert.deepEqual([s.opening, s.closing, s.checked], [10000000, 47494750, true]);
  const wrong = fromRows(splitCsv(CSV.replace('"75,000.00"', '"76,000.00"')));
  assert.equal(wrong.checked, false);
  assert.ok(wrong.lines[0].doubt);
});

test("newest first, one amount column, and web pages saved as Excel", async () => {
  const s = fromRows([["Date", "Details", "Amount", "Type", "Balance"],
    ["03 Feb 2026", "From Ada", "500", "CR", "1400"], ["02 Feb 2026", "To Musa", "100", "DR", "900"]]);
  assert.deepEqual(s.lines.map((l) => l.amount), [-10000, 50000]);
  assert.ok(s.checked);
  const html = `<table><tr><th>Date</th><th>Remarks</th><th>Withdrawals</th><th>Deposits</th></tr><tr><td>1-Jan-2026</td><td>Rent &amp; light</td><td>2,000.00</td><td></td></tr></table>`;
  assert.deepEqual((await readStatement("a.xls", new TextEncoder().encode(html))).lines.map((l) => [l.description, l.amount]), [["Rent & light", -200000]]);
  // A file it does not know is shown to a person, who says what each column is.
  await assert.rejects(readStatement("a.csv", new TextEncoder().encode("hello")), (e: Error) => e instanceof Unmapped);
});

const at = (text: string, from: number) => ({ text, from, to: from + text.length * 5 });
test("a PDF page is read from places on the page, with the sign taken from the balance", () => {
  const row = (...cells: [string, number][]) => cells.map(([t, x]) => at(t, x));
  const page = (rows: ReturnType<typeof row>[]) => rows.map((pieces, i) => ({ page: 1, down: i * 12, tall: 10, pieces }));
  const body = [
    row(["01-Feb-2026", 10], ["01-Feb-2026", 70], ["TRF TO MUSA", 140], ["25,000.00", 300], ["75,000.00", 500]),
    row(["DIESEL FOR GENERATOR", 140]),
    row(["02-Feb-2026", 10], ["02-Feb-2026", 70], ["FROM ADA", 140], ["400,000.00", 400], ["475,000.00", 500]),
  ];
  const s = fromPage(page([row(["Opening Balance", 10], ["100,000.00", 500]), ...body, row(["Closing Balance", 10], ["475,000.00", 500])]));
  assert.deepEqual(s.lines.map((l) => [l.on, l.description, l.amount]), [
    ["2026-02-01", "TRF TO MUSA DIESEL FOR GENERATOR", -2500000], ["2026-02-02", "FROM ADA", 40000000]]);
  assert.ok(s.checked);
  const turned = fromPage(page([body[2], body[0], body[1]]));
  assert.equal(turned.lines[1].amount, 40000000);
  assert.deepEqual([turned.lines[0].doubt, turned.checked], [true, false]); // Nothing says which way the oldest went.
  const headed = fromPage(page([row(["Date", 10], ["Debit", 320], ["Credit", 420], ["Balance", 500]), body[0]]));
  assert.equal(headed.lines[0].amount, -2500000);
  // Dates set in the middle of a description that takes two lines.
  const print = (down: number, ...cells: [string, number][]) => ({ page: 1, down, tall: 10, pieces: row(...cells) });
  const middle = fromPage([
    print(0, ["Date", 10], ["Debit", 320], ["Credit", 420], ["Balance", 500]),
    print(20, ["TRF TO MUSA", 140]), print(26, ["01-Feb-2026", 10], ["25,000.00", 300], ["75,000.00", 500]), print(32, ["DIESEL", 140]),
    print(50, ["FROM ADA", 140]), print(56, ["02-Feb-2026", 10], ["400,000.00", 400], ["475,000.00", 500]), print(62, ["FOODS", 140]),
    print(90, ["Example Bank, Lagos", 10]),
  ]);
  assert.deepEqual(middle.lines.map((l) => l.description), ["TRF TO MUSA DIESEL", "FROM ADA FOODS"]);
});

// ---------- working offline ----------

let live: Database;
let local: Database;
let user: User;
const quiet = (q: (t: string, p?: unknown[]) => Promise<Row[]>, event: string) =>
  q("insert into ops.security_log (user_id, event, kind) values ($1,$2,'change')", [user.id, event]);
const book = (database: Database, action: string, input: Record<string, string>) => finance(database, user, action, input, quiet);
const offline = async <T>(run: () => Promise<T>) => {
  process.env.RICK_OFFLINE = "test";
  try { return await run(); } finally { delete process.env.RICK_OFFLINE; }
};
const sync = async () => {
  const sent = await parcel(local.query);
  const outcomes = await deliver(live, sent);
  await settle(local, await copyLive(live), sent.groups, outcomes);
  return outcomes;
};
const total = async (database: Database, account: string) =>
  Number((await database.query("select coalesce(sum(debit - credit),0) as n from ops.journal_lines where account = $1", [account]))[0].n);

before(async () => {
  [live, local] = [await openLocal(), await openLocal()];
  [user] = (await live.query(
    "insert into ops.users (name, email, role, password_hash) values ('Amaka','a@test.local','accountant','-') returning id, name, email, role")) as User[];
  await prepareOffline(local);
  await book(live, "add_bill", { supplier: "Landlord", category: "6000", amount: "50,000", billed_on: "2026-01-05" });
  await sync();
});

test("work done offline arrives in the live books exactly once", async () => {
  await offline(async () => {
    await book(local, "import_statement", { account: "1010", lines: "2026-02-01\tTRF MUSA DIESEL\t-25,000.00\n2026-02-01\tTRF MUSA DIESEL\t-25,000.00\n2026-02-02\tRENT\t-50,000.00" });
    const lines = await local.query("select id, description from ops.statement_lines order by description, id");
    assert.equal(lines.length, 3);
    const [rent, diesel] = [lines[0], lines[1]];
    await book(local, "explain", { statement_id: diesel.id, account: "6030", memo: "Diesel" });
    await assert.rejects(book(local, "explain", { statement_id: diesel.id, account: "6030", memo: "Diesel" }), /already been recorded/);
    const [bill] = await local.query("select id from ops.bills");
    await book(local, "explain", { statement_id: rent.id, bill_id: bill.id });
  });
  assert.equal(await total(live, "6030"), 0);
  const sent = await parcel(local.query);
  assert.deepEqual((await deliver(live, sent)).map((o) => o.error), [undefined, undefined, undefined]);
  // The answer was lost on the way, so it is all sent again.
  await sync();
  for (const database of [live, local]) {
    assert.equal(await total(database, "6030"), 2500000);
    assert.equal(await total(database, "2000"), 0);
    assert.equal(await total(database, "1010"), -7500000);
    assert.equal((await database.query("select 1 from ops.statement_lines where journal_line_id is null")).length, 1);
  }
  assert.match((await live.query("select number from ops.journal_entries where memo = 'Diesel'"))[0].number, /^JNL-L/);
  assert.equal((await parcel(local.query)).groups.length, 0);
});

test("importing the same statement again adds nothing", async () => {
  await offline(() => book(local, "import_statement", { account: "1010", lines: "2026-02-01\tTRF MUSA DIESEL\t-25,000.00\n2026-02-01\tTRF MUSA DIESEL\t-25,000.00" }));
  assert.equal((await local.query("select 1 from ops.statement_lines")).length, 3);
  await sync();
});

test("the live and offline books never give out the same number", async () => {
  await book(live, "journal", { date: "2026-02-03", memo: "Online", lines: JSON.stringify([{ account: "1010", debit: "10" }, { account: "3000", credit: "10" }]) });
  await offline(() => book(local, "journal", { date: "2026-02-03", memo: "Offline", lines: JSON.stringify([{ account: "1010", debit: "20" }, { account: "3000", credit: "20" }]) }));
  assert.deepEqual((await sync()).map((o) => o.error), [undefined]);
  assert.equal(await total(local, "3000"), -3000);
});

test("a change that clashes is set aside with a reason, and the rest still goes", async () => {
  await book(live, "add_bill", { supplier: "Printer", category: "6040", amount: "7,000", billed_on: "2026-02-04" });
  await sync();
  const [bill] = await live.query("select id from ops.bills where supplier = 'Printer'");
  await book(live, "pay_bill", { bill_id: bill.id, account: "1010", method: "transfer", paid_on: "2026-02-05" });
  await offline(async () => {
    await book(local, "pay_bill", { bill_id: bill.id, account: "1000", method: "cash", paid_on: "2026-02-05" });
    await book(local, "add_bill", { supplier: "Cleaner", category: "6040", amount: "1,000", billed_on: "2026-02-05" });
    await book(local, "journal", { date: "2026-01-05", memo: "Late", lines: JSON.stringify([{ account: "6040", debit: "1" }, { account: "1000", credit: "1" }]) });
  });
  await book(live, "close_period", { period: "2026-01" });
  const errors = (await sync()).map((o) => o.error);
  assert.match(errors[0]!, /same record online/);
  assert.equal(errors[1], undefined);
  assert.match(errors[2]!, /closed/);
  assert.equal(await total(live, "2000"), -100000);
  assert.equal(await total(local, "1000"), 0);
  const failed = await local.query("select what from ops.offline_failed order by at");
  assert.equal(failed.length, 2);
  assert.ok(failed.some((f) => /Printer/.test(f.what)));
});
