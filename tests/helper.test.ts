import assert from "node:assert/strict";
import { before, test } from "node:test";
import { openLocal, type Database } from "../src/lib/db.ts";
import { answerFor } from "../src/lib/helper.ts";
import { ROLES, type Role, type User } from "../src/lib/rules.ts";
import { createOrder } from "../src/lib/workflow.ts";

let database: Database;
const people = {} as Record<Role, User>;
before(async () => {
  database = await openLocal();
  for (const role of Object.keys(ROLES) as Role[]) {
    const [user] = await database.query("insert into ops.users (name, email, password_hash, role) values ($1,$2,'-',$3) returning id, name, email, role", [ROLES[role], `${role}@test.local`, role]);
    people[role] = user as User;
  }
  await database.query("insert into ops.products (name, unit, price_kobo, public_visible, stock) values ('Hake','carton',3000000,true,300)");
  const [hake] = await database.query("select id from ops.products where name = 'Hake'");
  await database.query("insert into ops.stock_moves (product_id, change, balance, reason) values ($1, 300, 300, 'Opening stock')", [hake.id]);
  const order = (name: string) => ({ customer_name: name, customer_phone: "0800", fulfilment: "pickup", items: JSON.stringify([{ product: "Hake", quantity: "2", unit: "carton" }]) });
  await createOrder(database, people.field_marketer, order("Mama Bisi"));
  await createOrder(database, people.marketing_officer, order("Alhaji Musa"));
});
const asks = (role: Role, message: string, u: { do: string; words?: string; topic?: string }) =>
  answerFor(database, people[role], message, { words: "", topic: "none", ...u });

test("staff see only their own orders through the assistant", async () => {
  const mine = await asks("field_marketer", "where is my order for Mama Bisi", { do: "order_status", words: "Mama Bisi" });
  assert.match(mine.links![0].label, /Mama Bisi: Submitted, waiting on the marketing manager/);
  const theirs = await asks("field_marketer", "where is the order for Alhaji Musa", { do: "order_status", words: "Alhaji Musa" });
  assert.equal(theirs.links, undefined);
  assert.match(theirs.text, /no order of yours/);
  // A name the AI made up, not in the message, is never searched.
  const madeUp = await asks("field_marketer", "my order please", { do: "order_status", words: "Alhaji Musa" });
  assert.match(madeUp.text, /Which order/);
  assert.equal((await asks("field_marketer", "my orders", { do: "my_orders" })).links!.length, 1);
});

test("prices only for those who may see them; stock, commission, delivery and help for everyone", async () => {
  assert.match((await asks("field_marketer", "price of hake", { do: "prices", words: "hake" })).text, /Ask the marketing manager/);
  assert.match((await asks("marketing_manager", "price of hake", { do: "prices", words: "hake" })).text, /Hake: ₦30,000\.00 per carton/);
  assert.match((await asks("marketing_officer", "how much hake is left", { do: "stock", words: "hake" })).text, /Hake 300 cartons/);
  assert.match((await asks("marketing_officer", "my commission", { do: "my_commission" })).text, /You earn 0\.5% of what you sell\. You have no commission yet/);
  assert.match((await asks("warehouse", "my commission", { do: "my_commission" })).text, /0\.5% of what you sell, paid straight away/);
  assert.match((await asks("field_marketer", "delivery to Ogun", { do: "delivery_fee", words: "Ogun" })).text, /₦800\.00 a carton.*sales rep's orders go there free/);
  assert.match((await asks("warehouse", "how do I install", { do: "how_to", topic: "install_app" })).text, /Download the staff app/);
  assert.match((await asks("warehouse", "waiting", { do: "waiting_on_me" })).text, /Nothing is waiting on you/);
});

test("a copy for WhatsApp shows prices only to those allowed, and sending it is noted in the history", async () => {
  const { orderText } = await import("../src/lib/order-text.ts");
  const { act, getOrder, listOrders } = await import("../src/lib/workflow.ts");
  const [o] = await listOrders(database, people.field_marketer);
  const { order, items } = (await getOrder(database, people.field_marketer, o.id))!;
  const text = orderText(order, items, null, "https://rilstack.xyz/staff/orders/x");
  assert.match(text, /\*Rick Investments order ORD-\d+\*[\s\S]*Customer: Mama Bisi, 0800[\s\S]*- Hake: 2 carton[\s\S]*Placed by: Marketer \(marketer\)/);
  assert.doesNotMatch(text, /Total|₦/);
  assert.match(orderText(order, items, 6000000, ""), /Total: ₦60,000\.00/);
  await act(database, people.field_marketer, o.id, "whatsapp_sent", {});
  const { events } = (await getOrder(database, people.director, o.id))!;
  assert.equal(events.at(-1)!.note, "Copy sent to the company WhatsApp");
  await assert.rejects(act(database, people.marketing_officer, o.id, "whatsapp_sent", {}), /not found/);
});
