import assert from "node:assert/strict";
import { before, test } from "node:test";
import { fromPicture, keepColumns, knownColumns, saveDraft, startDraft, twins, type Draft } from "../src/lib/bank-import.ts";
import { openLocal, type Database, type Row } from "../src/lib/db.ts";
import { finance } from "../src/lib/finance.ts";
import { Refused } from "../src/lib/input.ts";
import type { Print } from "../src/lib/pages.ts";
import { Scanned, Unmapped, readStatement } from "../src/lib/statement.ts";
import type { User } from "../src/lib/rules.ts";
import { toPrints } from "../src/app/staff/read-picture.ts";

let database: Database;
const people = {} as Record<string, User>;
const log = async () => {};
const no = (promise: Promise<unknown>, pattern: RegExp) => assert.rejects(promise, (e: Error) => e instanceof Refused && pattern.test(e.message));
before(async () => {
  database = await openLocal();
  for (const role of ["accountant", "marketing_manager"]) {
    people[role] = (await database.query("insert into ops.users (name, email, password_hash, role) values ($1,$2,'-',$1) returning *", [role, `${role}@t.local`]))[0] as User;
  }
});
const CSV = "Trans Date,Narration,Withdrawal,Deposit,Balance\n01/12/2026,Transfer from Ada,,500.00,1500.00\n02/12/2026,Diesel,200.00,,1300.00\n";
const read = (text: string, known?: Parameters<typeof readStatement>[3]) => readStatement("s.csv", new TextEncoder().encode(text), undefined, known);
const draftOf = (row: Row, change: Partial<Draft> = {}): Draft => ({ account: row.account, opening: Number(row.opening_kobo), closing: Number(row.closing_kobo), lines: row.lines, ...change });
const get = async (id: string) => (await database.query("select * from ops.statement_imports where id = $1", [id]))[0];
const decide = (action: string, id: string, draft?: Draft, who = people.accountant) => finance(database, who, action, { import_id: id, draft: JSON.stringify(draft ?? null) }, log);
const count = async () => (await database.query("select count(*)::int as n from ops.statement_lines"))[0].n;

test("a statement is a draft until it is confirmed, and every line remembers where it came from", async () => {
  const id = await startDraft(database.query, people.accountant, { name: "dec.csv", method: "csv", account: "1010" }, await read(CSV));
  assert.equal(await count(), 0);
  const row = await get(id);
  assert.equal(Number(row.opening_kobo), 100000);
  const lines = row.lines.map((l: object, i: number) => (i ? { ...l, description: "Diesel for the van" } : { ...l, off: true }));
  await database.tx((q) => saveDraft(q, id, draftOf(row, { lines })));
  assert.equal((await get(id)).lines[1].description, "Diesel for the van");
  await no(decide("confirm_statement", id, draftOf(row), people.marketing_manager), /role/);
  await decide("confirm_statement", id, draftOf(await get(id)));
  const made = await database.query("select * from ops.statement_lines");
  assert.deepEqual(made.map((m) => [m.description, Number(m.amount_kobo), m.import_id]), [["Diesel for the van", -20000, id]]);
  await no(decide("confirm_statement", id, draftOf(row)), /already been decided/);
  await no(decide("discard_statement", id), /already been decided/);
});

test("the same statement again is shown as already here and adds nothing twice", async () => {
  const id = await startDraft(database.query, people.accountant, { name: "again.csv", method: "csv", account: "1010" }, await read(CSV.replace("Diesel", "Diesel for the van")));
  const row = await get(id);
  assert.deepEqual(await twins(database.query, "1010", row.lines, id), ["", "same"]);
  assert.deepEqual(await twins(database.query, "1010", [{ ...row.lines[1], description: "DIESEL" }], id), ["like"]);
  const had = await count();
  await decide("confirm_statement", id, draftOf(row));
  assert.equal(await count(), had + 1);
});

test("a draft with a missing date, a future date, no amount or an unchecked picture is refused", async () => {
  const id = await startDraft(database.query, people.accountant, { name: "photo.jpg", method: "picture", account: "1010" }, {
    opening: null, closing: null, checked: false, lines: [{ on: "2026-12-03", description: "Rent", amount: -5000, balance: null, doubt: false, unsure: ["amount"], raw: "03 Dec Rent 50.00" }],
  });
  const row = await get(id);
  const line = row.lines[0];
  const bad = (change: object, pattern: RegExp) => no(decide("confirm_statement", id, draftOf(row, { lines: [{ ...line, seen: true, ...change }] })), pattern);
  await bad({ on: "" }, /needs a date/);
  await bad({ on: "2099-01-01" }, /not happened yet/);
  await bad({ amount: 0 }, /needs an amount/);
  await bad({ off: true }, /left out/);
  await bad({ seen: false }, /not read clearly/);
  // Saying in the browser that it was clear does not make it so.
  await bad({ seen: false, unsure: [] }, /not read clearly/);
  await no(decide("confirm_statement", id, draftOf(row, { account: "4000", lines: [{ ...line, seen: true }] })), /bank or cash account/);
  await decide("discard_statement", id);
  assert.equal((await get(id)).status, "discarded");
});

test("columns that a person explains once are remembered for that account", async () => {
  const odd = "Wen,Wetin,Komot,Enta\n05/12/2026,Fuel,300.00,\n06/12/2026,From Bola,,900.00\n";
  const error = await read(odd).then(() => null, (e) => e);
  assert.ok(error instanceof Unmapped);
  const columns = { date: 0, words: 1, out: 2, in: 3 };
  assert.deepEqual((await read(odd, { at: 0, columns })).lines.map((l) => l.amount), [-30000, 90000]);
  await keepColumns(database.query, "1010", { at: 0, columns, head: error.rows[0] });
  await keepColumns(database.query, "1000", { at: -1, columns: { date: 1, amount: 0 }, head: [] });
  assert.deepEqual(await knownColumns(database.query, "1010", [["My bank"], ["Wen", "Wetin", "Komot", "Enta"]]), { at: 1, columns });
  assert.equal(await knownColumns(database.query, "1010", [["Something", "else"]]), undefined);
  assert.equal((await knownColumns(database.query, "1000", [["1.00", "x"]]))!.at, -1);
});

test("words read from a picture become bank lines, and what was unclear is marked", () => {
  const word = (text: string, x0: number, y0: number, confidence = 95, wide = text.length * 12) => ({ text, confidence, bbox: { x0, y0, x1: x0 + wide, y1: y0 + 24 } });
  const prints: Print[] = toPrints([
    word("Date", 0, 0), word("Description", 200, 0), word("Debit", 700, 0), word("Credit", 900, 0), word("Balance", 1100, 0),
    word("01/12/2026", 0, 60), word("Opening", 200, 60), word("balance", 296, 60), word("1,000.00", 1090, 60),
    word("02/12/2026", 0, 120), word("Musa", 200, 121), word("diesel", 258, 119, 40), word("200.00", 690, 120), word("800.00", 1100, 120),
    word("|", 660, 118), word("03/12/2026", 0, 180), word("Ada", 200, 180), word("1.500,00", 880, 180), word("2,300.00", 1080, 180),
    word("04/1 212026", 0, 240, 88), word("Rent", 200, 240), word("300.00", 690, 240), word("2,000.00", 1080, 240), word("oo", 600, 240, 0),
  ], 1);
  const { lines, opening, closing } = fromPicture(prints);
  // Typed from the paper by a person, so that a missed line always shows.
  assert.deepEqual([opening, closing], [null, null]);
  assert.deepEqual(lines.map((l) => [l.on, l.description, l.amount, l.balance]), [["2026-12-02", "Musa diesel", -20000, 80000], ["2026-12-03", "Ada", 150000, 230000], ["", "Rent", -30000, 200000]]);
  assert.deepEqual(lines.map((l) => l.unsure), [["description"], ["amount"], ["date"]]);
  assert.throws(() => fromPicture(toPrints([word("Hello", 0, 0)], 1)), Refused);
});

test("a PDF made of pictures is handed to the picture reader", async () => {
  const pdf = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>`;
  await assert.rejects(readStatement("scan.pdf", new TextEncoder().encode(pdf)), Scanned);
});
