import assert from "node:assert/strict";
import { before, test } from "node:test";
import { openLocal, type Database } from "../src/lib/db.ts";
import { makePdf } from "../src/lib/pdf.ts";
import { sheetOf } from "../src/lib/sheets.ts";
import { handSignature, hasSignature, storeSignature } from "../src/lib/signature.ts";

// A tiny, valid 1x1 PNG stands in for the real signature, which is never kept in the code.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

let database: Database;
before(async () => {
  database = await openLocal();
});

const doc = (over: Record<string, unknown> = {}) => ({
  id: "00000000-0000-0000-0000-000000000001", kind: "invoice", number: "INV-1", version: 1, status: "signed", replaced: false,
  signed_at: "2026-12-24T10:00:00Z", created_at: "2026-12-24T09:00:00Z", signer_name: "Agbapuru Chiso Richard Ebo", signer_role: "director",
  auth_method: "password", hash: "abc",
  content: JSON.stringify({ order: "ORD-1", bill_to: "Mama Bisi", total: 3000000, tax: 0, items: [{ product: "Hake", quantity: "1", unit: "carton", unit_price: 3000000, line_total: 3000000 }] }),
  ...over,
});

test("the signature is stored in the database and only a real PNG is accepted", async () => {
  assert.equal(await hasSignature(database.query), false);
  assert.match((await storeSignature(database.query, "x", "data:image/jpeg;base64,AAAA"))!, /not a picture/);
  assert.match((await storeSignature(database.query, "x", "data:image/png;base64,AAAA"))!, /not a picture/);
  assert.equal(await storeSignature(database.query, "x", `data:image/png;base64,${PNG}`), null);
  assert.equal(await hasSignature(database.query), true);
  assert.equal((await handSignature(database.query))!.toString("base64"), PNG);
});

test("a director's signature goes on signed documents, never on one signed on their behalf or not yet signed", () => {
  assert.deepEqual(sheetOf(doc()).signed, { name: "Agbapuru Chiso Richard Ebo", title: "Director", stamp: "24 DEC 2026", hand: true });
  assert.equal(sheetOf(doc({ signer_role: "stand-in", signer_name: "Accountant" })).signed!.hand, false);
  assert.equal(sheetOf(doc({ status: "draft", signed_at: null })).signed, undefined);
  assert.equal(sheetOf(doc({ replaced: true })).signed, undefined);
});

test("a signed invoice PDF carries the signature picture and the stamp", async () => {
  const hand = await handSignature(database.query);
  const pdf = await makePdf({ title: "INV-1", blocks: [{ kind: "sheet", sheet: sheetOf(doc()) }], by: "test", bare: true, hand });
  const text = pdf.toString("latin1");
  assert.match(text, /\/Subtype \/Image/);
  const without = await makePdf({ title: "INV-1", blocks: [{ kind: "sheet", sheet: sheetOf(doc()) }], by: "test", bare: true });
  assert.ok(pdf.length > without.length);
});
