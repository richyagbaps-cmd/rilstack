import assert from "node:assert/strict";
import { before, test } from "node:test";
import { saveProduct } from "../src/lib/catalog.ts";
import { getCustomer, listCustomers, lookAlikes, statementOf } from "../src/lib/customers.ts";
import { daily } from "../src/lib/daily.ts";
import { openLocal, type Database } from "../src/lib/db.ts";
import { chart, finance } from "../src/lib/finance.ts";
import { byStage, lateOrders, lowStock, targetProgress } from "../src/lib/kpi.ts";
import { runMore } from "../src/lib/more.ts";
import { notify } from "../src/lib/notify.ts";
import { hashPassword, reused, storePassword } from "../src/lib/passwords.ts";
import { changeStock } from "../src/lib/stock.ts";
import { ROLES, discountOf, today, type Role, type User } from "../src/lib/rules.ts";
import { Refused, act, createOrder, getOrder, type Input } from "../src/lib/workflow.ts";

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
  await saveProduct(database, people.warehouse, { name: "Salt", unit: "bags" });
  await changeStock(database, people.warehouse, { product_id: (await database.query("select id from ops.products where name = 'Rice'"))[0].id, kind: "received", quantity: "100" });
  await database.query(
    "insert into ops.settings (key, value) values ('finance', '{\"vat_percent\": 7.5}') on conflict (key) do update set value = excluded.value",
  );
});

const no = (promise: Promise<unknown>, pattern: RegExp) =>
  assert.rejects(promise, (e: Error) => e instanceof Refused && pattern.test(e.message));
const run = (who: Role, id: string, action: string, input: Input = {}) =>
  act(database, people[who], id, action, input, { ip: "9.9.9.9", agent: "test" });
const more = (who: Role, action: string, input: Input = {}) => runMore(database, people[who], action, input, async () => {});
const books = (who: Role, action: string, input: Input) => finance(database, people[who], action, input, async () => {});
const onScreen = async (id: string): Promise<Input> => {
  const doc = (await getOrder(database, people.director, id))!.docs.at(-1)!;
  return { document_id: doc.id, hash: doc.hash, password: PASSWORD };
};
const balance = async (code: string) => (await chart(database.query)).find((a) => a.code === code)!.balance;
let ref = 0;

async function sold(phone: string, items: object[], discount = "", name = "Ada Foods") {
  const order = { customer_name: name, customer_phone: phone, fulfilment: "pickup", items: JSON.stringify(items), discount };
  const id = await createOrder(database, people.marketing_manager, order);
  await run("marketing_manager", id, "accept_items", order);
  await run("director", id, "approve", await onScreen(id));
  const [{ total }] = await database.query("select (content::jsonb->>'total')::bigint as total from ops.documents where order_id = $1 and kind = 'item_list'", [id]);
  await run("accountant", id, "record_payment", { amount: String(Number(total) / 100), method: "transfer", reference: `T${++ref}`, paid_on: today() });
  await run("accountant", id, "confirm_payment", {});
  await run("accountant", id, "submit_invoice", { bill_to: name });
  await run("director", id, "sign", await onScreen(id));
  await run("accountant", id, "record_invoice");
  await run("warehouse", id, "load_goods");
  await run("warehouse", id, "submit_waybill", { person: "Musa", person_phone: "0801" });
  await run("director", id, "sign", await onScreen(id));
  await run("warehouse", id, "release");
  return id;
}

test("orders join one customer by phone, however the number is written", async () => {
  await createOrder(database, people.marketing_manager, { customer_name: "Bola Stores", customer_phone: "0803 111 2222", fulfilment: "pickup", items: JSON.stringify([{ product: "Rice", quantity: "1", unit: "bags" }]) });
  await createOrder(database, people.marketing_manager, { customer_name: "Bola Stores Ltd", customer_phone: "+234 803 111 2222", fulfilment: "pickup", items: JSON.stringify([{ product: "Rice", quantity: "1", unit: "bags" }]) });
  const [c] = await database.query("select * from ops.customers where phone = '08031112222'");
  assert.equal(c.name, "Bola Stores");
  assert.equal((await getCustomer(database.query, c.id))!.orders.length, 2);
  const alike = await lookAlikes(database.query, "2348031112222", "");
  assert.equal(alike[0].id, c.id);
  assert.ok(alike[0].same_phone);
  assert.ok((await lookAlikes(database.query, "", "bola stores")).some((r) => r.id === c.id));
});

test("a discount comes off the item list, the invoice and VAT only counts taxable goods", async () => {
  assert.deepEqual(discountOf("10%", 100000), { amount: 10000, label: "Discount 10%" });
  assert.ok("error" in (discountOf("abc", 100)! as object));
  const [salt] = await database.query("select id from ops.products where name = 'Salt'");
  await saveProduct(database, people.director, { product_id: salt.id, availability: "in_stock", unit: "bags", active: "on", vat: "" });
  const id = await sold("0805", [{ product: "Rice", quantity: "2", unit: "bags", price: "1000" }, { product: "Salt", quantity: "1", unit: "bags", price: "2000" }], "10%");
  const [invoice] = await database.query("select content from ops.documents where order_id = $1 and kind = 'invoice'", [id]);
  const c = JSON.parse(invoice.content);
  assert.equal(c.subtotal, 400000);
  assert.equal(c.discount.amount, 40000);
  assert.equal(c.total, 360000);
  // Only the rice carries VAT: half of the goods, so half of the discounted total.
  assert.equal(c.tax, Math.round((180000 * 7.5) / 107.5));
});

test("large bills wait for the director, the largest for both", async () => {
  await more("director", "save_controls", { director_above: "1000", both_above: "5000", retention_years: "7" });
  const add = (amount: string) => books("accountant", "add_bill", { supplier: "Landlord", category: "6000", amount, billed_on: today(), account: "1010", method: "transfer", reference: `B${amount}` });
  await add("2000");
  const [big] = await database.query("select * from ops.bills where amount_kobo = 200000");
  assert.equal(big.paid_on, null, "not paid straight away");
  await no(books("accountant", "pay_bill", { bill_id: big.id, paid_on: today(), account: "1010", method: "transfer", reference: `P${++ref}` }), /director must approve/);
  await more("director", "approve_bill", { bill_id: big.id });
  await books("accountant", "pay_bill", { bill_id: big.id, paid_on: today(), account: "1010", method: "transfer", reference: `P${++ref}` });
  await add("6000");
  const [huge] = await database.query("select * from ops.bills where amount_kobo = 600000");
  await more("director", "approve_bill", { bill_id: huge.id });
  await no(books("accountant", "pay_bill", { bill_id: huge.id, paid_on: today(), account: "1010", method: "transfer", reference: `P${++ref}` }), /accountant and the director must both/);
  await more("accountant", "approve_bill", { bill_id: huge.id });
  await books("accountant", "pay_bill", { bill_id: huge.id, paid_on: today(), account: "1010", method: "transfer", reference: `P${++ref}` });
  await add("10");
  const [small] = await database.query("select paid_on from ops.bills where amount_kobo = 1000");
  assert.ok(small.paid_on, "small bills are paid at once");
  await more("director", "save_controls", { director_above: "", both_above: "", retention_years: "7" });
});

test("a return puts goods back, credits the customer and refunds the money", async () => {
  const id = await sold("0806", [{ product: "Rice", quantity: "4", unit: "bags", price: "1000" }]);
  const [{ stock: before }] = await database.query("select stock from ops.products where name = 'Rice'");
  const sales = await balance("4000");
  await no(more("accountant", "record_return", { order_id: id, mode: "restock", reason: "x", items: JSON.stringify([{ product: "Rice", quantity: "5" }]) }), /more is being returned/);
  await more("accountant", "record_return", {
    order_id: id, mode: "restock", reason: "Two bags were wet", items: JSON.stringify([{ product: "Rice", quantity: "2" }]),
    credit: "2000", refund: "2000", account: "1010",
  });
  const [{ stock: after }] = await database.query("select stock from ops.products where name = 'Rice'");
  assert.equal(Number(after) - Number(before), 2);
  assert.equal(sales - (await balance("4000")), 200000);
  const [c] = await database.query("select customer_id from ops.orders where id = $1", [id]);
  const s = await statementOf(database.query, c.customer_id);
  assert.equal(s!.balance, 0, "paid in full, credited, refunded: nothing owed either way");
  assert.ok(s!.rows.some((r) => r.what.startsWith("Credit note CRN-")));
  await no(more("warehouse", "record_return", { order_id: id }), /Your role/);
});

test("a customer's personal details can be removed, and the figures stay", async () => {
  const id = await sold("0807", [{ product: "Rice", quantity: "1", unit: "bags", price: "1000" }], "", "Private Person");
  const [{ customer_id }] = await database.query("select customer_id from ops.orders where id = $1", [id]);
  await no(more("director", "anonymize_customer", { customer_id, confirm: "no" }), /Type REMOVE/);
  await more("director", "anonymize_customer", { customer_id, confirm: "remove" });
  const [o] = await database.query("select customer_name, customer_phone from ops.orders where id = $1", [id]);
  assert.equal(o.customer_name, "Removed customer");
  assert.ok(o.customer_phone.startsWith("removed-"));
  assert.ok(!(await listCustomers(database.query, "Private")).length);
  const [{ n }] = await database.query("select count(*)::int as n from ops.documents where order_id = $1 and kind = 'invoice'", [id]);
  assert.equal(n, 1);
});

test("old passwords cannot come back", async () => {
  const u = people.accountant.id;
  assert.ok(await reused(database, u, PASSWORD));
  await storePassword(database, u, await hashPassword("a brand new long passphrase"));
  assert.ok(await reused(database, u, PASSWORD), "the old one is in the history");
  assert.ok(!(await reused(database, u, "something else entirely here")));
  await storePassword(database, u, await hashPassword(PASSWORD));
});

test("the year-end close moves profit to retained earnings and locks the year", async () => {
  const year = Number(today().slice(0, 4)) - 1;
  await database.query("insert into ops.accounts (code, name, type) values ('4100','Test income','revenue') on conflict do nothing");
  await books("accountant", "journal", { date: `${year}-06-01`, memo: "Old sale", lines: JSON.stringify([{ account: "1010", debit: "500" }, { account: "4100", credit: "500" }]) });
  const earnings = await balance("3100");
  await more("director", "close_year", { year: String(year) });
  assert.equal((await balance("3100")) - earnings, 50000, "profit of 500 is now retained earnings");
  await no(books("accountant", "journal", { date: `${year}-07-01`, memo: "Late", lines: JSON.stringify([{ account: "1010", debit: "1" }, { account: "4100", credit: "1" }]) }), /closed/);
  await no(more("accountant", "close_year", { year: String(year) }), /Your role/);
  await more("director", "reopen_year", { year: String(year), note: "Found a missing bill" });
  assert.equal(await balance("3100"), earnings);
});

test("alerts reach the right people, and the director cannot turn off security", async () => {
  await database.query("update ops.users set muted = '{stock,security}' where id in ($1, $2)", [people.warehouse.id, people.director.id]);
  await notify(database.query, { roles: ["warehouse", "director"] }, "stock", "low");
  await notify(database.query, { roles: ["warehouse", "director"] }, "security", "locked");
  const got = async (u: User) => (await database.query("select kind from ops.notifications where user_id = $1 and kind in ('stock','security','message')", [u.id])).map((r) => r.kind);
  assert.deepEqual(await got(people.warehouse), []);
  assert.deepEqual((await got(people.director)).sort(), ["security"]);
  await notify(database.query, { users: [people.accountant.id] }, "message", "once", "", "same");
  await notify(database.query, { users: [people.accountant.id] }, "message", "once", "", "same");
  assert.equal((await got(people.accountant)).length, 1);
});

test("the morning run drafts monthly orders and flags late ones", async () => {
  const id = await createOrder(database, people.marketing_manager, { customer_name: "Monthly Mart", customer_phone: "0809", fulfilment: "pickup", items: JSON.stringify([{ product: "Rice", quantity: "3", unit: "bags" }]) });
  await more("marketing_manager", "save_template", { order_id: id, name: "Monthly rice", day_of_month: String(Number(today().slice(8, 10)) > 28 ? 28 : Number(today().slice(8, 10))) });
  await database.query("update ops.orders set waiting_since = now() - interval '3 days' where id = $1", [id]);
  const on = Number(today().slice(8, 10)) > 28 ? `${today().slice(0, 8)}28` : today();
  await daily(database, on);
  const drafted = await database.query("select id from ops.orders where customer_name = 'Monthly Mart' and notes like 'Monthly order%'");
  assert.equal(drafted.length, 1);
  await daily(database, on);
  assert.equal((await database.query("select id from ops.orders where customer_name = 'Monthly Mart' and notes like 'Monthly order%'")).length, 1, "only once a month");
  assert.ok((await lateOrders(database.query)).some((o) => o.id === id));
  const [late] = await database.query("select count(*)::int as n from ops.notifications where kind = 'late' and link = $1", [`/staff/orders/${id}`]);
  assert.ok(late.n >= 1);
  assert.ok((await byStage(database.query)).length > 0);
  assert.ok(Array.isArray(await targetProgress(database.query)));
});

test("stock below its line is flagged", async () => {
  const [rice] = await database.query("select id, stock from ops.products where name = 'Rice'");
  await saveProduct(database, people.warehouse, { product_id: rice.id, availability: "in_stock", low_at: String(Number(rice.stock) + 1), sku: "RICE-50" });
  assert.ok((await lowStock(database.query)).some((p) => p.id === rice.id));
  await no(saveProduct(database, people.warehouse, { product_id: (await database.query("select id from ops.products where name = 'Salt'"))[0].id, availability: "in_stock", sku: "rice-50" }), /already has that code/);
});

test("cancelling commission after a partial return takes back only what is left", async () => {
  const [{ order_id }] = await database.query("select order_id from ops.returns order by created_at limit 1");
  const entries = await database.query("select amount_kobo, reversal_of, partial_of from ops.commission_entries where order_id = $1", [order_id]);
  if (!entries.length) return;
  const [order] = await database.query("select * from ops.orders where id = $1", [order_id]);
  const { takeBack } = await import("../src/lib/commission.ts");
  await database.tx((q) => takeBack(q, people.director, order, "test"));
  const [{ net }] = await database.query("select coalesce(sum(amount_kobo), 0)::bigint as net from ops.commission_entries where order_id = $1", [order_id]);
  assert.equal(Number(net), 0);
});
