import assert from "node:assert/strict";
import { before, test } from "node:test";
import { openLocal, type Database } from "../src/lib/db.ts";
import { planTotals, practiceYear, type Plan } from "../src/lib/practice.ts";
import { ROLES, kiloPrice, type Role, type User } from "../src/lib/rules.ts";
import { Refused, act, createWebOrder, getOrder } from "../src/lib/workflow.ts";
import { productChoices, saveProduct } from "../src/lib/catalog.ts";

let database: Database;
const people = {} as Record<Role, User>;

before(async () => {
  database = await openLocal();
  for (const role of Object.keys(ROLES) as Role[]) {
    const [user] = await database.query(
      "insert into ops.users (name, email, password_hash, role) values ($1,$2,'-',$3) returning id, name, email, role",
      [ROLES[role], `${role}@test.local`, role],
    );
    people[role] = user as User;
  }
  await database.query(
    `insert into ops.products (name, unit, price_kobo, unit_kg, cost_kobo, public_visible, availability) values
       ('Tilapia', 'carton', 100000, 7, 60000, true, 'in_stock'),
       ('Catfish', 'bag', 500000, 25, null, true, 'out'),
       ('Hidden', 'bag', 500000, 25, null, false, 'in_stock')`,
  );
});

const no = (promise: Promise<unknown>, pattern: RegExp) =>
  assert.rejects(promise, (e: Error) => e instanceof Refused && pattern.test(e.message));
const KILO = kiloPrice(100000, 7);
const web = (product: string, quantity: string, unit: string, total: number, more = {}) =>
  createWebOrder(database, {
    customer_name: "Ada", customer_phone: "0801 234 5678", fulfilment: "delivery", address: "Okota", notes: "",
    items: JSON.stringify([{ product, quantity, unit }]), total: String(total), ...more,
  });

test("a kilo never costs less than its share of the pack", () => {
  assert.equal(kiloPrice(9_100_000, 10), 910_000);
  assert.ok(KILO * 7 >= 100000);
});

test("website orders take prices from the list, never from the customer", async () => {
  const { id, total } = await web("Tilapia", "2", "carton", 200000);
  assert.equal(total, 200000);
  const { order, items } = (await getOrder(database, people.marketing_manager, id))!;
  assert.equal(order.status, "submitted");
  assert.equal(items[0].price, "1000.00");
  assert.equal((await web("Tilapia", "2.5", "kg", Math.round(KILO * 2.5))).total, Math.round(KILO * 2.5));
  await no(web("Tilapia", "2", "carton", 1), /prices have changed/);
  await no(web("Tilapia", "1.5", "carton", 150000), /whole cartons/);
  await no(web("Tilapia", "1", "truck", 100000), /how to buy/);
  await no(web("Catfish", "1", "bag", 500000), /out of stock/);
  await no(web("Hidden", "1", "bag", 500000), /no longer on the price list/);
  await no(web("Tilapia", "20000", "carton", 2_000_000_000), /call us/);
  await no(web("Tilapia", "1", "carton", 100000, { customer_phone: "12" }), /phone number/);
});

test("a website order lands in the staff queue with the customer's delivery state", async () => {
  const { id } = await web("Tilapia", "1", "carton", 100000, { delivery_state: "Kano" });
  const { order } = (await getOrder(database, people.marketing_manager, id))!;
  assert.equal(order.source, "website");
  assert.equal(order.delivery_state, "Kano");
  const pickup = await web("Tilapia", "1", "carton", 100000, { fulfilment: "pickup", address: "", delivery_state: "" });
  assert.equal((await getOrder(database, people.marketing_manager, pickup.id))!.order.delivery_state, "");
  await no(web("Tilapia", "1", "carton", 100000, { delivery_state: "Atlantis" }), /state/);
});

test("a website order is confirmed by hand and cannot be returned", async () => {
  const { id } = await web("Tilapia", "1", "carton", 100000);
  await no(act(database, people.marketing_manager, id, "return", { note: "No" }), /./);
  for (const role of ["warehouse", "accountant", "field_marketer", "marketing_officer"] as Role[]) {
    assert.equal(await getOrder(database, people[role], id), null, role);
  }
  await act(database, people.marketing_manager, id, "cancel", { note: "Could not reach them" });
  assert.equal((await getOrder(database, people.director, id))!.order.status, "cancelled");
});

test("the warehouse, marketing manager and director set prices, and staff get them ready filled in", async () => {
  const [fish] = await database.query("select * from ops.products where name = 'Tilapia'");
  const input = { product_id: fish.id, availability: "in_stock", unit: "carton", public_visible: "on", active: "on", price: "2,000", unit_kg: "10" };
  const priceNow = async () => Number((await database.query("select price_kobo from ops.products where id = $1", [fish.id]))[0].price_kobo);
  await assert.rejects(saveProduct(database, people.field_marketer, input), /cannot change/);
  await saveProduct(database, people.accountant, { ...input, cost: "600" });
  assert.equal(await priceNow(), 100000);
  await saveProduct(database, people.marketing_manager, input);
  assert.equal(await priceNow(), 200000);
  const pick = async (prices: boolean) => (await productChoices(database.query, prices)).find((c) => c.name === "Tilapia")!;
  assert.deepEqual([(await pick(true)).price, (await pick(true)).kiloPrice], ["2000.00", "200.00"]);
  assert.equal((await pick(false)).price, undefined);
});

// Made-up numbers.
const PLAN: Plan = {
  year: 2030, uplift: 0.5,
  products: [
    { name: "A", unit: "carton", kg: 10, origin: "X", description: "", units: 100, samples: 2, shipments: 4, landed: 49000, document_price: 1000 },
    { name: "B", unit: "bag", kg: 20, origin: "Y", description: "", units: 51, samples: 1, shipments: 1, landed: 50000, document_price: 2000 },
  ],
  monthly: [{ name: "Rent", amount: 1000 }], launch: [{ name: "All", amount: 60000 }],
  depreciation: 100, capital_allowance: 100, tax: { income: 0.3, levy: 0.04 },
};

test("the practice year adds up to the plan and is the same every time", () => {
  const log = practiceYear(PLAN);
  const totals = planTotals(PLAN);
  const sum = (key: "money_in" | "money_out" | "kilos") => log.reduce((n, r) => n + r[key], 0);
  assert.equal(totals.revenue, 98 * 4 * 1500 + 50 * 3000);
  assert.equal(sum("money_in"), totals.revenue);
  assert.equal(sum("money_out"), totals.landed + totals.monthly * 12);
  assert.equal(sum("kilos"), 98 * 4 * 10 + 50 * 20);
  assert.ok(log.every((r) => r.day.startsWith("2030-")));
  assert.deepEqual(practiceYear(PLAN), log);
});
