import assert from "node:assert/strict";
import { before, test } from "node:test";
import { openLocal, type Database, type Row } from "../src/lib/db.ts";
import { hashPassword } from "../src/lib/passwords.ts";
import { ROLES, covers, lineTotal, parseNaira, parseQuantity, type Role, type User } from "../src/lib/rules.ts";
import { changeStock } from "../src/lib/stock.ts";
import { freeToSell, productChoices } from "../src/lib/catalog.ts";
import { Refused, act, createOrder, getOrder, listOrders, type Input } from "../src/lib/workflow.ts";

let database: Database;
const people = {} as Record<Role, User>;
const roles = Object.keys(ROLES) as Role[];
const PASSWORD = "correct horse battery";

before(async () => {
  database = await openLocal();
  const hash = await hashPassword(PASSWORD);
  for (const role of roles) {
    const [user] = await database.query(
      "insert into ops.users (name, email, password_hash, role) values ($1,$2,$3,$4) returning id, name, email, role",
      [ROLES[role], `${role}@test.local`, hash, role],
    );
    people[role] = user as User;
  }
});

const items = (price = "1,000.50") =>
  JSON.stringify([
    { product: "Rice", quantity: "2.5", unit: "bags", price },
    { product: "Beans", quantity: "1", unit: "bag", price: "500" },
  ]);
// Goods: 2.5 x 1000.50 = 2501.25, plus 500. Delivery to Lagos: 3.5 bags count as 4, under 20 bags so double: 4 x 5,000 x 2.
const FEE = 4_000_000;
const TOTAL = 300125 + FEE;
const DELIVERY = { customer_name: "Ada", customer_phone: "0800", fulfilment: "delivery", address: "Lagos", items: items() };
const WAYBILL = { person: "Musa", person_phone: "0801", vehicle: "LAG-1" };
let ref = 0;
const pay = (amount = "43001.25") => ({ amount, method: "transfer", reference: `T${++ref}`, paid_on: "2026-01-05" });

/** What the approved item list asks to be paid, in naira, as typed on the payment form. */
const approvedTotal = (o: { docs: Row[] }) =>
  (JSON.parse(o.docs.filter((d) => d.kind === "item_list").at(-1)!.content).total / 100).toFixed(2);
const run = (role: Role, id: string, action: string, input: Input = {}) =>
  act(database, people[role], id, action, input);
const view = async (id: string) => (await getOrder(database, people.director, id))!;
const status = async (id: string) => (await view(id)).order.status as string;
const review = async (id: string, extra: Input = {}): Promise<Input> => {
  const doc = (await view(id)).docs.at(-1)!;
  return { document_id: doc.id, hash: doc.hash, ...extra };
};
const no = (promise: Promise<unknown>, pattern: RegExp) =>
  assert.rejects(promise, (e: Error) => e instanceof Refused && pattern.test(e.message));

type Stage = { from: string; role: Role; action: string; data?: (id: string) => Promise<Input> | Input; to: string };
const signing = (id: string) => review(id, { password: PASSWORD });
const PATH: Stage[] = [
  { from: "submitted", role: "marketing_manager", action: "accept", to: "accepted" },
  { from: "accepted", role: "marketing_manager", action: "submit_items", data: () => ({ items: items() }), to: "item_list_review" },
  { from: "item_list_review", role: "director", action: "approve", data: (id) => review(id), to: "items_approved" },
  { from: "items_approved", role: "accountant", action: "record_payment", data: async (id) => pay(approvedTotal(await view(id))), to: "items_approved" },
  { from: "items_approved", role: "accountant", action: "confirm_payment", to: "payment_confirmed" },
  { from: "payment_confirmed", role: "accountant", action: "submit_invoice", data: () => ({ bill_to: "Ada" }), to: "invoice_review" },
  { from: "invoice_review", role: "director", action: "sign", data: signing, to: "invoice_signed" },
  { from: "invoice_signed", role: "accountant", action: "record_invoice", to: "invoice_recorded" },
  { from: "invoice_recorded", role: "warehouse", action: "load_goods", to: "goods_loaded" },
  { from: "goods_loaded", role: "warehouse", action: "submit_waybill", data: () => WAYBILL, to: "waybill_review" },
  { from: "waybill_review", role: "director", action: "sign", data: signing, to: "waybill_signed" },
  { from: "waybill_signed", role: "warehouse", action: "release", to: "dispatched" },
  { from: "dispatched", role: "warehouse", action: "complete", to: "completed" },
];

/** Drives a new order along the normal path until it reaches `target`. */
async function orderAt(target: string, details: Input = DELIVERY) {
  const id = await createOrder(database, people.field_marketer, details);
  for (const stage of PATH) {
    if ((await status(id)) === target) return id;
    await run(stage.role, id, stage.action, stage.action === "accept" ? details : await stage.data?.(id));
  }
  return id;
}

test("money and quantities are exact", () => {
  assert.equal(parseNaira("₦1,250.5"), 125050);
  assert.equal(parseNaira("1.234"), null);
  assert.equal(parseNaira("-5"), null);
  assert.equal(parseQuantity("0"), null);
  assert.equal(lineTotal(2500, 100050), 250125);
  assert.equal(lineTotal(333, 100), 33);
});

test("an order goes all the way through, with every step in its history", async () => {
  const id = await orderAt("completed");
  const { events, docs, order } = await view(id);
  assert.equal(order.status, "completed");
  assert.deepEqual(events.slice(1).map((e) => e.to_status), PATH.map((s) => s.to));
  for (let i = 1; i < events.length; i++) assert.equal(events[i].from_status, events[i - 1].to_status);
  const signed = events.filter((e) => e.action.endsWith("_signed"));
  assert.equal(signed.length, 2);
  for (const e of signed) {
    assert.ok(docs.some((d) => d.hash === e.doc_hash && d.version === e.doc_version && d.signed_at));
  }
  const invoice = JSON.parse(docs.find((d) => d.kind === "invoice")!.content);
  assert.equal(invoice.total, TOTAL);
  assert.equal(invoice.delivery.amount, FEE, "the invoice carries the delivery fee");
  const [earned] = await database.query("select base_kobo from ops.commission_entries where order_id = $1", [id]);
  if (earned) assert.equal(Number(earned.base_kobo), TOTAL - FEE, "commission leaves delivery out");
  const [carried] = await database.query(
    "select coalesce(sum(l.credit), 0)::bigint as fee from ops.journal_lines l join ops.journal_entries e on e.id = l.entry_id where e.source_id = $1 and l.account = '4100'",
    [id],
  );
  assert.equal(Number(carried.fee), FEE, "delivery is booked as delivery income");
});

test("pickup is free and shown as Pickup", async () => {
  const id = await orderAt("items_approved", { ...DELIVERY, fulfilment: "pickup", address: "" });
  const list = JSON.parse((await view(id)).docs.filter((d) => d.kind === "item_list").at(-1)!.content);
  assert.deepEqual(list.delivery, { label: "Pickup", amount: 0 });
  assert.equal(list.total, 300125);
});

test("the director can do every step alone, recorded as the director", async () => {
  const id = await createOrder(database, people.director, DELIVERY);
  for (const stage of PATH) {
    await run("director", id, stage.action, stage.action === "accept" ? DELIVERY : await stage.data?.(id));
  }
  const { events, order } = await view(id);
  assert.equal(order.status, "completed");
  assert.ok(events.every((e) => e.actor_role === "director" && e.actor_name === people.director.name));

  const back = await createOrder(database, people.field_marketer, DELIVERY);
  await run("director", back, "return", { note: "No phone" });
  await run("director", back, "resubmit", { ...DELIVERY, customer_phone: "0809" });
  assert.equal((await view(back)).order.status, "submitted");
  assert.equal((await view(back)).events.at(-1)!.actor_role, "director");

  const refund = await orderAt("payment_confirmed");
  await run("director", refund, "cancel", { note: "Changed mind" });
  await run("director", refund, "pay_refund", { amount: "43001.25", account: "1010" });
  assert.equal((await view(refund)).order.refund_due, false);
});

test("pickup orders end in picked_up", async () => {
  const id = await orderAt("waybill_signed", { ...DELIVERY, fulfilment: "pickup", address: "" });
  await run("warehouse", id, "release");
  assert.equal(await status(id), "picked_up");
  await run("warehouse", id, "complete");
});

test("at every stage, only the right role can do only the right action", async () => {
  const everything = { ...DELIVERY, ...WAYBILL, ...pay(), note: "x", password: PASSWORD, bill_to: "A" };
  const extra: Record<string, string[]> = {
    submitted: ["return"],
    item_list_review: ["query", "reject"],
    invoice_review: ["query", "reject"],
    waybill_review: ["query", "reject"],
    items_approved: ["void_payment"],
  };
  const actions = new Set([
    ...PATH.map((s) => s.action), "return", "resubmit", "query", "reject",
    "revise_items", "revise_invoice", "revise_waybill", "void_payment", "constructor",
  ]);
  const stages = [...new Set(PATH.map((s) => s.from)), "completed"];
  for (const from of stages) {
    const id = await orderAt(from);
    const allowed = PATH.filter((s) => s.from === from);
    for (const action of actions) {
      const valid = allowed.some((s) => s.action === action) || extra[from]?.includes(action);
      const owner = allowed[0]?.role;
      const input = { ...everything, ...(from.endsWith("_review") ? await review(id) : {}) };
      for (const role of roles) {
        if (valid && covers(people[role], owner)) continue;
        await assert.rejects(run(role, id, action, input), Refused, `${role} ${action} at ${from}`);
      }
    }
    assert.equal(await status(id), from);
  }
});

test("a returned order goes back to the person who sent it, and only them", async () => {
  await no(createOrder(database, people.accountant, DELIVERY), /cannot submit orders/);
  const id = await createOrder(database, people.marketing_officer, DELIVERY);
  await no(run("marketing_manager", id, "return"), /reason/);
  await run("marketing_manager", id, "return", { note: "No phone" });
  await no(run("field_marketer", id, "resubmit", DELIVERY), /not found/);
  await run("marketing_officer", id, "resubmit", { ...DELIVERY, customer_phone: "0809" });
  const { order, events } = await view(id);
  assert.equal(order.status, "submitted");
  assert.match(events.at(-1)!.note, /customer phone/);
});

test("a query pauses the order; answering keeps or revises the version", async () => {
  const id = await orderAt("item_list_review");
  await no(run("director", id, "query", await review(id)), /question/);
  await run("director", id, "query", await review(id, { note: "Why this price?" }));
  await no(run("accountant", id, "record_payment", pay()), /not found/);
  await no(run("director", id, "approve", await review(id)), /not waiting/);
  await no(run("marketing_manager", id, "revise_items", { items: items() }), /answer/);
  await run("marketing_manager", id, "revise_items", { items: items(), note: "Market rate" });
  assert.equal((await view(id)).docs.length, 1);
  await run("director", id, "query", await review(id, { note: "Still high" }));
  await run("marketing_manager", id, "revise_items", { items: items("900"), note: "Lowered" });
  const { docs } = await view(id);
  assert.deepEqual(docs.map((d) => [d.version, d.status]), [[1, "superseded"], [2, "in_review"]]);
  await run("director", id, "approve", await review(id));
  assert.equal(await status(id), "items_approved");
});

test("a rejected invoice is voided, the payment stays, and v2 can be signed", async () => {
  const id = await orderAt("invoice_review");
  await run("director", id, "reject", await review(id, { note: "Wrong name" }));
  await run("accountant", id, "revise_invoice", { bill_to: "Ada Ltd", items: items("1"), total: "1" });
  const { docs, payments } = await view(id);
  const invoices = docs.filter((d) => d.kind === "invoice");
  assert.deepEqual(invoices.map((d) => d.status), ["rejected", "in_review"]);
  assert.equal(invoices[0].number, invoices[1].number);
  assert.equal(JSON.parse(invoices[1].content).total, TOTAL, "the form cannot change invoice lines");
  assert.equal(payments.length, 1);
  await run("director", id, "sign", await signing(id));
});

test("signing needs the password and the version on screen", async () => {
  const id = await orderAt("invoice_review");
  const stale = await signing(id);
  await no(run("director", id, "sign", { ...stale, password: "nope" }), /Wrong password/);
  await run("director", id, "query", { ...stale, note: "?" });
  await run("accountant", id, "revise_invoice", { bill_to: "Changed", note: "ok" });
  await no(run("director", id, "sign", stale), /has changed/);
  assert.equal(await status(id), "invoice_review");
});

test("payment must match the approved total, and a reference counts once", async () => {
  const id = await orderAt("items_approved");
  const part = pay("1000");
  await run("accountant", id, "record_payment", part);
  await no(run("accountant", id, "confirm_payment"), /do not match/);
  const other = await orderAt("items_approved");
  const copied = { ...part, reference: part.reference.toLowerCase() };
  await no(run("accountant", other, "record_payment", copied), /already/);
  await no(run("accountant", id, "record_payment", { ...pay(), paid_on: "2999-01-01" }), /future/);
  const wrong = (await view(id)).payments[0].id;
  await run("accountant", id, "void_payment", { payment_id: wrong, note: "Typo" });
  await run("accountant", id, "record_payment", pay());
  await run("accountant", id, "confirm_payment");
});

test("cancelling follows the payment and dispatch rules", async () => {
  const early = await orderAt("items_approved");
  await no(run("accountant", early, "cancel", { note: "x" }), /cannot cancel/);
  await no(run("marketing_manager", early, "cancel"), /reason/);
  await run("marketing_manager", early, "cancel", { note: "Customer left" });
  const paid = await orderAt("payment_confirmed");
  await no(run("marketing_manager", paid, "cancel", { note: "x" }), /cannot cancel/);
  await run("director", paid, "cancel", { note: "Refunding" });
  const gone = await orderAt("dispatched");
  await no(run("warehouse", gone, "cancel", { note: "x" }), /cannot cancel/);
  await run("director", gone, "cancel", { note: "Lost" });
  assert.match((await view(gone)).events.at(-1)!.action, /exception/);
  await no(run("director", await orderAt("completed"), "cancel", { note: "x" }), /cannot cancel/);
});

test("the warehouse and submitters never receive financial data", async () => {
  const id = await orderAt("completed");
  const hidden = await orderAt("invoice_signed");
  assert.equal(await getOrder(database, people.warehouse, hidden), null);
  assert.ok(!(await listOrders(database, people.warehouse)).some((o) => o.id === hidden));
  for (const role of ["warehouse", "field_marketer"] as Role[]) {
    const seen = JSON.stringify(await getOrder(database, people[role], id));
    assert.doesNotMatch(seen, /unit_price|line_total|amount_kobo|₦|300125|3,001|43,001/, role);
  }
  assert.equal(await getOrder(database, people.marketing_officer, id), null);
});

test("the database itself refuses to rewrite history or signed documents", async () => {
  const id = await orderAt("completed");
  for (const sql of [
    "update ops.events set note = 'x' where order_id = $1",
    "delete from ops.events where order_id = $1",
    "update ops.documents set status = 'rejected' where order_id = $1",
    "delete from ops.documents where order_id = $1",
    "delete from ops.signatures where document_id in (select id from ops.documents where order_id = $1)",
  ]) {
    await assert.rejects(database.query(sql, [id]), /cannot be/);
  }
});

test("two people acting at once cannot both win", async () => {
  const id = await orderAt("item_list_review");
  const input = await review(id, { note: "x" });
  const results = await Promise.allSettled([
    run("director", id, "approve", input),
    run("director", id, "reject", input),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
});

test("a signed waybill takes goods out of stock at once; a new version and a cancel put them right", async () => {
  await database.query("insert into ops.products (name, unit) values ('Rice','bags'),('Beans','bag') on conflict do nothing");
  const [rice] = await database.query("select id from ops.products where name = 'Rice'");
  const [beans] = await database.query("select id from ops.products where name = 'Beans'");
  const left = async () => Number((await database.query("select stock from ops.products where id = $1", [rice.id]))[0].stock);
  await no(changeStock(database, people.marketing_manager, { kind: "received", product_id: rice.id, quantity: "5" }), /Only the warehouse/);
  await no(changeStock(database, people.warehouse, { kind: "received", product_id: rice.id, quantity: "-5" }), /how many/);
  await changeStock(database, people.warehouse, { kind: "received", product_id: rice.id, quantity: "1000" });
  await changeStock(database, people.warehouse, { kind: "received", product_id: beans.id, quantity: "1000" });
  const start = await left();
  const base = (await freeToSell(database.query)).rice; // earlier tests leave some sold and not supplied
  const sold = await orderAt("payment_confirmed");
  assert.equal((await freeToSell(database.query)).rice, base - 2.5, "sold but not supplied is not free to sell");
  assert.equal((await freeToSell(database.query, sold)).rice, base, "the order being edited is left out");
  const typing = (await productChoices(database.query)).find((c) => c.name === "Rice")!;
  assert.equal(typing.free, base - 2.5, "the order form starts from the same number");
  await run("director", sold, "cancel", { note: "Only a check" });
  assert.equal((await freeToSell(database.query)).rice, base);
  const id = await orderAt("waybill_review");
  assert.equal(await left(), start, "nothing leaves before the waybill is signed");
  await run("director", id, "sign", await signing(id));
  assert.equal(await left(), start - 2.5, "signing takes the goods out at once");
  await run("warehouse", id, "amend_waybill", { ...WAYBILL, note: "New driver" });
  await run("director", id, "sign", await signing(id));
  assert.equal(await left(), start - 2.5, "a new version does not take the goods twice");
  await run("director", id, "cancel", { note: "Customer changed their mind" });
  assert.equal(await left(), start, "goods that never left go back");
  await no(changeStock(database, people.warehouse, { kind: "count", product_id: rice.id, quantity: "4" }), /why/);
  await changeStock(database, people.warehouse, { kind: "count", product_id: rice.id, quantity: "0", note: "Monthly count" });
  assert.equal(await left(), 0);
  assert.equal((await database.query("select availability from ops.products where id = $1", [rice.id]))[0].availability, "out");
  await assert.rejects(database.query("delete from ops.stock_moves"), /cannot be changed/);

  // With nothing free to sell, only the director's override lets the sale and the supply through.
  const short = await orderAt("item_list_review");
  await no(run("director", short, "approve", await review(short)), /Not enough stock.*Rice/);
  await run("director", short, "approve", await review(short, { override: "on" }));
  assert.match((await view(short)).events.at(-1)!.note, /stock short \(director's decision\)/);
  for (const stage of PATH.slice(3, 10)) await run(stage.role, short, stage.action, await stage.data?.(short));
  assert.match(JSON.parse((await view(short)).docs.at(-1)!.content).invoice, /^INV-/, "the waybill names the invoice");
  await no(run("director", short, "sign", await signing(short)), /Not enough stock.*in the store/);
  await run("director", short, "sign", await review(short, { password: PASSWORD, override: "on" }));
  assert.equal(await left(), -2.5, "the store goes below zero until the goods come in");
  await changeStock(database, people.warehouse, { kind: "received", product_id: rice.id, quantity: "1000" });
});

test("the person who placed the order keeps the sale unless the director changes it", async () => {
  const id = await createOrder(database, people.field_marketer, DELIVERY);
  await no(run("marketing_manager", id, "accept", { ...DELIVERY, attributed_to: people.marketing_officer.id }), /Only the director/);
  await run("marketing_manager", id, "accept", { ...DELIVERY, attributed_to: people.field_marketer.id });
  assert.equal((await view(id)).order.attributed_to, people.field_marketer.id);
  const other = await createOrder(database, people.field_marketer, DELIVERY);
  await run("director", other, "accept", { ...DELIVERY, attributed_to: people.marketing_officer.id });
  assert.equal((await view(other)).order.attributed_to, people.marketing_officer.id);
});
test("five wrong passwords lock signing", async () => {
  const id = await orderAt("invoice_review");
  const input = await review(id, { password: "wrong" });
  for (let i = 0; i < 5; i++) await no(run("director", id, "sign", input), /Wrong/);
  await no(run("director", id, "sign", { ...input, password: PASSWORD }), /Too many/);
});
