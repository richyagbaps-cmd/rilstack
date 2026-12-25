import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { commissionEntries, commissionOwed } from "../src/lib/commission.ts";
import { openLocal, type Database } from "../src/lib/db.ts";
import { REPORTS, chart, finance } from "../src/lib/finance.ts";
import { hashPassword } from "../src/lib/passwords.ts";
import { PRESETS, behind, facts, pivot, presetPivot, reach, readPivot } from "../src/lib/pivot.ts";
import { ROLES, today, type Role, type User } from "../src/lib/rules.ts";
import { Refused, act, createOrder, createWebOrder, getOrder, listOrders, type Input } from "../src/lib/workflow.ts";

let database: Database;
const people = {} as Record<Role, User>;
const PASSWORD = "correct horse battery";
before(async () => {
  database = await openLocal();
  const hash = await hashPassword(PASSWORD);
  for (const role of Object.keys(ROLES) as Role[]) {
    const [user] = await database.query(
      "insert into ops.users (name, email, password_hash, role) values ($1,$2,$3,$4) returning id, name, email, role", [ROLES[role], `${role}@test.local`, hash, role],
    );
    people[role] = user as User;
  }
  await database.query("insert into ops.products (name, unit, price_kobo, public_visible, category, stock) values ('Rice','bag',100000,true,'Grains',100000)");
  // Most of these tests use one flat 2% for every seller; the real rates by role have a test of their own below.
  await database.query(`insert into ops.settings (key, value) values ('commission', '{"rates": {"field_marketer": 2, "marketing_officer": 2, "marketing_manager": 2, "director": 2, "other": 0}}')`);
});
const YEAR = Number(today().slice(0, 4));
const no = (promise: Promise<unknown>, pattern: RegExp) => assert.rejects(promise, (e: Error) => e instanceof Refused && pattern.test(e.message));
const run = (role: Role, id: string, action: string, input: Input = {}) => act(database, people[role], id, action, input);
const books = (role: Role, action: string, input: Input) => finance(database, people[role], action, input, async () => {});
/** Runs as if it were the given day of this year (Lagos time), for the year-end payout rule. */
async function on<T>(day: string, f: () => Promise<T>): Promise<T> {
  mock.timers.enable({ apis: ["Date"], now: Date.parse(`${YEAR}-${day}T12:00:00+01:00`) });
  try { return await f(); } finally { mock.timers.reset(); }
}
const approvePayouts = (role: Role, input: Input) => on("12-24", () => books(role, "approve_payouts", input));
const view = async (id: string) => (await getOrder(database, people.director, id))!;
const balance = async (code: string) => (await chart(database.query)).find((a) => a.code === code)!.balance;
const owed = async (role: Role) => (await commissionOwed(database.query, YEAR)).find((p) => p.id === people[role].id);
const onScreen = async (id: string): Promise<Input> => {
  const doc = (await view(id)).docs.at(-1)!;
  return { document_id: doc.id, hash: doc.hash, password: PASSWORD };
};
let ref = 0;
const ORDER = (price: string, quantity = "1") => ({
  customer_name: "Ada", customer_phone: "0800", fulfilment: "pickup", items: JSON.stringify([{ product: "Rice", quantity, unit: "bag", price }, { product: "Beans", quantity: "1", unit: "bag", price: "10" }]),
});
async function sell(by: Role, price: string, extra: Input = {}) {
  const order = ORDER(price);
  const id = await createOrder(database, people[by], { ...order, ...extra });
  await run("marketing_manager", id, "accept_items", order);
  await run("director", id, "approve", await onScreen(id));
  const { total } = JSON.parse((await view(id)).docs.at(-1)!.content);
  await run("accountant", id, "record_payment", { amount: String(total / 100), method: "transfer", reference: `C${++ref}`, paid_on: today() });
  await run("accountant", id, "confirm_payment");
  await run("accountant", id, "submit_invoice", { bill_to: "Ada" });
  await run("director", id, "sign", await onScreen(id));
  assert.equal((await database.query("select 1 from ops.commission_entries where order_id = $1", [id])).length, 0, "nothing is earned before the invoice is recorded");
  await run("accountant", id, "record_invoice");
  return id;
}

test("2% goes to whoever brought the sale, not whoever typed it, to the nearest naira", async () => {
  const id = await sell("marketing_officer", "1,240", { attributed_to: people.field_marketer.id });
  assert.equal((await view(id)).order.attributed_to, people.field_marketer.id);
  // 2% of 1,250 is 25.
  assert.equal((await owed("field_marketer"))!.owed, 2500);
  assert.equal(await owed("marketing_officer"), undefined);
  assert.equal(await balance("2300"), 2500);
  await sell("field_marketer", "15"); // 2% of 25 is 0.50, which rounds to 1
  assert.equal((await owed("field_marketer"))!.owed, 2600);
  assert.ok((await listOrders(database, people.field_marketer)).some((o) => o.id === id), "they see it, though someone else typed it");
});

test("no order is accepted without somebody attached, and only the director moves it later", async () => {
  const web = await createWebOrder(database, {
    customer_name: "Bola", customer_phone: "08012345678", fulfilment: "pickup", items: JSON.stringify([{ product: "Rice", quantity: "1", unit: "bag" }]), total: "100000",
  });
  const form = ORDER("1000");
  await no(run("marketing_manager", web.id, "accept_items", form), /who brought this sale/);
  await no(run("marketing_manager", web.id, "accept_items", { ...form, attributed_to: "outside" }), /name of the person who brought/);
  await run("marketing_manager", web.id, "accept_items", { ...form, attributed_to: people.marketing_officer.id });
  await no(run("marketing_manager", web.id, "reattribute", { attributed_to: people.field_marketer.id, note: "x" }), /Only the director/);
  await no(run("director", web.id, "reattribute", { attributed_to: people.field_marketer.id }), /reason/);
  await run("director", web.id, "reattribute", { attributed_to: people.field_marketer.id, note: "He called first" });
  const { order, events } = await view(web.id);
  assert.equal(order.attributed_to_name, "Marketer");
  assert.match(events.at(-1)!.note, /From Sales rep to Marketer: He called first/);
  await assert.rejects(database.query("update ops.orders set attributed_to = null where id = $1", [web.id]), /orders_attributed/);
});

test("moving or cancelling a recorded sale moves or takes back its commission", async () => {
  const before = (await owed("field_marketer"))!.owed;
  const id = await sell("field_marketer", "990"); // 1,000, so 20
  assert.equal((await owed("field_marketer"))!.owed, before + 2000);
  await run("director", id, "reattribute", { attributed_to: people.marketing_officer.id, note: "Wrong person" });
  assert.equal((await owed("field_marketer"))!.owed, before);
  assert.equal((await owed("marketing_officer"))!.owed, 2000);
  await run("director", id, "reattribute", { attributed_to: people.field_marketer.id, note: "Right after all" });
  await run("director", id, "cancel", { note: "Returned" });
  assert.equal((await owed("field_marketer"))!.owed, before);
  assert.equal((await owed("marketing_officer"))!.owed, 0);
  assert.equal(await balance("2300"), before);
  await assert.rejects(database.query("update ops.commission_entries set amount_kobo = 1"), /cannot be changed/);
});

test("a payout is approved by the director, paid once by the accountant, and can be part of what is owed", async () => {
  const me = people.field_marketer.id;
  const start = (await owed("field_marketer"))!.owed;
  const form = { year: String(YEAR), [`pay_${me}`]: "on", [`amount_${me}`]: "10" };
  await no(approvePayouts("accountant", form), /role cannot/);
  await no(on("12-22", () => books("director", "approve_payouts", form)), /paid out from 23 December/);
  await no(approvePayouts("director", { ...form, [`amount_${me}`]: "9,999" }), /no more than that/);
  await approvePayouts("director", form);
  assert.equal((await owed("field_marketer"))!.owed, start - 1000);
  const [payout] = await database.query("select * from ops.commission_payouts");
  const pay = { payout_id: payout.id, account: "1010", method: "transfer", reference: "NIP1", paid_on: today() };
  const bank = await balance("1010");
  await books("accountant", "pay_payout", pay);
  await no(books("accountant", "pay_payout", pay), /already been paid/);
  assert.equal(await balance("1010"), bank - 1000);
  assert.equal(await balance("2300"), start - 1000, "the books and the commission list agree");
  // Everything left, so every sale now shows as paid.
  await approvePayouts("director", { ...form, [`amount_${me}`]: String((start - 1000) / 100) });
  const [second] = await database.query("select * from ops.commission_payouts where status = 'approved'");
  await books("accountant", "pay_payout", { ...pay, payout_id: second.id, reference: "NIP2" });
  assert.deepEqual([...new Set((await commissionEntries(database.query, me)).map((e) => e.state))].sort(), ["Paid", "Sale undone", "Taken back"]);
  await assert.rejects(database.query("update ops.commission_payouts set amount_kobo = 5"), /cannot be changed/);
});

test("a new rate leaves earlier sales alone, and roles can be left out", async () => {
  await books("director", "commission_settings", { rate_field_marketer: "5", rate_marketing_officer: "0", rate_marketing_manager: "0", rate_director: "0", rate_other: "0", base: "invoice_total", withholding: "10" });
  await no(books("accountant", "commission_settings", { rate: "5" }), /role cannot/);
  const before = (await owed("field_marketer"))!.accrued;
  await sell("field_marketer", "990");
  assert.equal((await owed("field_marketer"))!.accrued, before + 5000);
  const officer = (await owed("marketing_officer"))!.accrued;
  await sell("marketing_officer", "990");
  assert.equal((await owed("marketing_officer"))!.accrued, officer);
  const me = people.field_marketer.id;
  await approvePayouts("director", { year: String(YEAR), [`pay_${me}`]: "on", [`amount_${me}`]: "50" });
  const [payout] = await database.query("select * from ops.commission_payouts where status = 'approved'");
  const bank = await balance("1010");
  await books("accountant", "pay_payout", { payout_id: payout.id, account: "1010", method: "cheque", reference: "000777", paid_on: today() });
  assert.deepEqual([bank - (await balance("1010")), await balance("2310")], [4500, 500]);
});

test("reports agree with the invoices and the books, and every number opens", async () => {
  await books("accountant", "add_bill", { supplier: "Okota Landlord", category: "6000", amount: "300", billed_on: today(), account: "1010", method: "cheque", reference: "000778" });
  await books("accountant", "add_bill", { supplier: "Musa", category: "6020", amount: "70", billed_on: today(), account: "1000", method: "cash" });
  const [wrong] = await database.query("select id from ops.bills where supplier = 'Musa'");
  await books("accountant", "void_bill", { bill_id: wrong.id, note: "Twice" });
  const base = readPivot({ period: "year" });
  const { query } = database;
  const sold = (await facts(query, people.director, base)).kept;
  const invoices = await query("select d.content from ops.orders o join ops.documents d on d.order_id = o.id and d.kind = 'invoice' and d.status = 'signed' where o.sold_on is not null and o.status <> 'cancelled'");
  const total = invoices.reduce((t, i) => t + JSON.parse(i.content).total, 0);
  assert.equal(sold.reduce((t, f) => t + f.amount, 0), total);
  assert.equal(await balance("4000"), total);

  const out = (await facts(query, people.director, readPivot({ kind: "payments" }))).kept;
  // Rent 300, commission 45 and the two earlier payouts; the voided one cancels itself.
  const [{ gone }] = await query("select sum(l.credit - l.debit) as gone from ops.journal_lines l join ops.journal_entries e on e.id = l.entry_id where l.account in ('1000','1010') and e.source_type in ('bill_payment','commission_payment')");
  assert.equal(out.reduce((t, f) => t + f.amount, 0), Number(gone));

  for (const group of Object.values(PRESETS)) {
    for (const preset of group) {
      const p = presetPivot(preset, base);
      const { kept } = await facts(query, people.director, p);
      const list = preset.only ? kept.filter(preset.only) : kept;
      const table = pivot(p, list);
      assert.ok(table.rows.every((r) => r.length === table.columns.length) && table.totals.length === table.columns.length, preset.name);
      for (const row of table.rows) {
        const cell = row.at(-1)!;
        if (typeof cell.value !== "number" || p.show.at(-1) !== "amount") continue;
        const part = list.filter((f) => Object.entries(cell.filters!).every(([dim, value]) => f.is[dim] === value));
        assert.equal(behind(part).reduce((t, b) => t + b.amount, 0), cell.value, preset.name);
      }
    }
  }
  const cut = pivot(readPivot({ kind: "commission", rows: "seller,product", cols: "quarter", show: "amount,count" }), (await facts(query, people.director, readPivot({ kind: "commission" }))).kept);
  assert.equal(cut.totals.at(-2)!.value, await balance("6060"));
});

test("people see only the reports their role allows", async () => {
  assert.deepEqual((["field_marketer", "marketing_manager", "accountant", "warehouse"] as Role[]).map((r) => [reach(people[r], "sales"), reach(people[r], "payments")]), [
    ["own", null], ["all", null], ["all", "all"], [null, null],
  ]);
  const own = (await facts(database.query, people.marketing_officer, readPivot({}))).all;
  assert.ok(own.length > 0 && own.every((f) => f.is.seller === "Sales rep"));
  assert.equal((await facts(database.query, people.marketing_manager, readPivot({ kind: "payments" }))).all.length, 0);
});

test("statements of account, cheques and the reconciliation add up", async () => {
  const range = { from: `${YEAR}-01-01`, to: today() };
  const ada = await REPORTS["customer-statement"].run(database.query, { ...range, who: "Ada" });
  assert.equal(typeof ada.totals!.at(-1), "number");
  const landlord = await REPORTS["supplier-statement"].run(database.query, { ...range, who: "Okota Landlord" });
  assert.equal(landlord.totals!.at(-1), 0);
  const cheques = await REPORTS.cheques.run(database.query, range);
  assert.deepEqual(cheques.rows.slice(0, -1).map((r) => [r[1], r[4]]).sort(), [["000777", "Issued, not cleared"], ["000778", "Issued, not cleared"]]);
  await books("accountant", "import_statement", { account: "1010", lines: `${today()}, CHQ 000778 LANDLORD, -300.00` });
  const after = await REPORTS.cheques.run(database.query, range);
  assert.match(String(after.rows.find((r) => r[1] === "000778")![4]), /^Cleared/);
  const position = await REPORTS["cash-position"].run(database.query, range);
  assert.equal(position.totals![1], (await balance("1000")) + (await balance("1010")));
});

test("the director can take a payment out of a seller's commission, and a void gives it back", async () => {
  await books("director", "commission_settings", { rate_field_marketer: "50", rate_marketing_officer: "0", rate_marketing_manager: "0", rate_director: "0", rate_other: "0", base: "invoice_total", withholding: "0" });
  await sell("field_marketer", "990"); // half of 1,000
  const start = (await owed("field_marketer"))!.owed;
  assert.ok(start >= 50_000);
  const order = ORDER("190"); // 200 with the beans
  const id = await createOrder(database, people.field_marketer, order);
  await run("marketing_manager", id, "accept_items", order);
  await run("director", id, "approve", await onScreen(id));
  const pay = { amount: "200", method: "commission", paid_on: today() };
  await no(run("warehouse", id, "pay_with_commission"), /not found/);
  await no(run("director", id, "record_payment", { ...pay, amount: String(start / 100 + 1) }), /not enough/);
  const [bank, owing] = [await balance("1010"), await balance("2300")];
  await run("director", id, "record_payment", pay);
  assert.equal((await owed("field_marketer"))!.owed, start - 20_000, "set aside at once, so it cannot be spent twice");
  const [payout] = await database.query("select * from ops.commission_payouts where payment_id is not null");
  assert.equal(payout.status, "approved");
  await no(books("accountant", "pay_payout", { payout_id: payout.id, account: "1010", method: "transfer", reference: "X1", paid_on: today() }), /Void that payment/);
  const [payment] = await database.query("select id from ops.payments where method = 'commission'");
  await run("accountant", id, "void_payment", { payment_id: payment.id, note: "Wrong person" });
  assert.equal((await owed("field_marketer"))!.owed, start);
  await run("director", id, "record_payment", pay);
  await run("accountant", id, "confirm_payment");
  const [settled] = await database.query("select * from ops.commission_payouts where payment_id is not null and status <> 'cancelled'");
  assert.equal(settled.status, "paid");
  assert.equal((await owed("field_marketer"))!.owed, start - 20_000);
  assert.deepEqual([await balance("1010"), await balance("2300")], [bank, owing - 20_000], "no cash moves; what is owed to the seller goes down");
  assert.match((await view(id)).events.find((e) => e.action === "payment_recorded" && /commission/.test(e.note))!.note, /Marketer, COM-/);
});

test("each role earns its own rate; other staff and outside people are paid straight away", async () => {
  await books("director", "commission_settings", { rate_field_marketer: "1", rate_marketing_officer: "0.5", rate_marketing_manager: "1", rate_director: "5", rate_other: "0.5", base: "invoice_total", withholding: "0" });
  const earned = async (id: string) => (await database.query("select u.name, c.amount_kobo::int as amount from ops.commission_entries c join ops.users u on u.id = c.user_id where c.order_id = $1", [id]))[0];
  // Each sale is 1,000 with the beans.
  assert.equal((await earned(await sell("field_marketer", "990"))).amount, 1000_00 * 0.01);
  assert.equal((await earned(await sell("marketing_officer", "990"))).amount, 1000_00 * 0.005);
  assert.equal((await earned(await sell("marketing_manager", "990"))).amount, 1000_00 * 0.01);
  assert.equal((await earned(await sell("director", "990"))).amount, 1000_00 * 0.05);
  // The warehouse brought a customer: half a percent, waiting for the accountant to pay at once.
  const store = await sell("field_marketer", "990", { attributed_to: people.warehouse.id });
  assert.equal((await earned(store)).amount, 500);
  const [now] = await database.query("select * from ops.commission_payouts where order_id = $1", [store]);
  assert.deepEqual([now.status, Number(now.amount_kobo)], ["approved", 500]);
  await books("accountant", "pay_payout", { payout_id: now.id, account: "1000", method: "cash", paid_on: today() });
  // Someone outside the company, kept by phone so the next sale finds them again.
  await no(sell("field_marketer", "990", { attributed_to: "outside", referrer_name: "Uche" }), /phone/);
  const first = await sell("field_marketer", "990", { attributed_to: "outside", referrer_name: "Uche", referrer_phone: "0803 111 2222" });
  const again = await sell("field_marketer", "990", { attributed_to: "outside", referrer_name: "Uche O.", referrer_phone: "08031112222" });
  assert.deepEqual([(await earned(first)).name, (await earned(again)).name], ["Uche", "Uche"]);
  const outside = await database.query("select * from ops.commission_payouts p join ops.users u on u.id = p.user_id where u.referrer and p.status = 'approved'");
  assert.equal(outside.length, 2);
  // Undo the sale before paying it and the payout is not made.
  await run("director", again, "cancel", { note: "Customer changed their mind" });
  assert.equal((await database.query("select status from ops.commission_payouts where order_id = $1", [again]))[0].status, "cancelled");
  const [uche] = await database.query("select active, password_hash from ops.users where referrer");
  assert.deepEqual([uche.active, uche.password_hash], [false, "-"], "outside people can never log in");
});

test("a seller can spend their own commission on their order, all of it, without seeing the price", async () => {
  await books("director", "commission_settings", { rate_field_marketer: "50", rate_marketing_officer: "0", rate_marketing_manager: "0", rate_director: "0", rate_other: "0", base: "invoice_total", withholding: "0" });
  await sell("field_marketer", "9990"); // half of 10,000
  const start = (await owed("field_marketer"))!.owed;
  const order = ORDER("190"); // 200 with the beans
  const id = await createOrder(database, people.field_marketer, order);
  await no(run("field_marketer", id, "pay_with_commission"), /cannot be paid for now/);
  await run("marketing_manager", id, "accept_items", order);
  await run("director", id, "approve", await onScreen(id));
  await no(run("marketing_officer", id, "pay_with_commission"), /not found/);
  await run("field_marketer", id, "pay_with_commission");
  assert.equal((await owed("field_marketer"))!.owed, start - 20_000);
  await no(run("field_marketer", id, "pay_with_commission"), /already paid/);
  // The accountant may also spend a seller's commission now.
  const other = await createOrder(database, people.field_marketer, order);
  await run("marketing_manager", other, "accept_items", order);
  await run("director", other, "approve", await onScreen(other));
  await run("accountant", other, "record_payment", { amount: "200", method: "commission", paid_on: today() });
  assert.equal((await owed("field_marketer"))!.owed, start - 40_000);
});

test("a new order alerts the director and the marketing manager, but not whoever placed it", async () => {
  const alerts = async (role: Role) => (await database.query("select body from ops.notifications where user_id = $1 and kind = 'order' order by id desc limit 1", [people[role].id]))[0]?.body;
  await createOrder(database, people.marketing_manager, ORDER("100"));
  const web = await createWebOrder(database, { customer_name: "Kemi", customer_phone: "08011112222", fulfilment: "pickup", items: JSON.stringify([{ product: "Rice", quantity: "1", unit: "bag" }]), total: "100000" });
  assert.match(await alerts("director"), new RegExp(`New website order ${web.number} from Kemi`));
  assert.match(await alerts("marketing_manager"), /New website order/);
  const placed = await database.query("select count(*)::int n from ops.notifications where kind = 'order' and body like '%placed by Marketing manager' and user_id = $1", [people.marketing_manager.id]);
  assert.equal(placed[0].n, 0, "nobody is told about their own order");
  assert.equal(await alerts("warehouse"), undefined);
});
