import { notify } from "./notify.ts";
import type { Database, Query, Row } from "./db.ts";
import { optional, refuse, type Input } from "./input.ts";
import { covers, has, type User } from "./rules.ts";

// How much of each product is in the store. The warehouse records what comes in and what a count finds;
// goods go out by themselves the moment the director signs a waybill.

export const seesStock = (user: User) => has(user, "warehouse", "marketing_manager", "accountant", "director");
export const keepsStock = (user: User) => covers(user, "warehouse");

/** A product is counted from the first time the warehouse records goods received or a count. Until then nothing is checked or taken. */
const COUNTED = "exists (select 1 from ops.stock_moves c where c.product_id = p.id and c.order_id is null)";

/** One change to one product's stock. The website's "in stock" label follows it. */
async function move(q: Query, user: User, product: string, change: number, reason: string, order?: string, doc?: string) {
  const [p] = await q("update ops.products set stock = stock + $2 where id = $1 returning stock, availability, low_at, name, unit", [product, change]);
  const left = Number(p.stock);
  const low = p.low_at === null ? null : Number(p.low_at);
  const label = left <= 0 ? "out" : low !== null && left <= low ? "low" : ["out", "low"].includes(p.availability) ? "in_stock" : p.availability;
  if (low !== null && left <= low && left - change > low) {
    await notify(q, { roles: ["warehouse", "director"] }, "stock", `Low stock: ${p.name} is down to ${left} ${p.unit} (alert line ${low}).`, "/staff/stock");
  }
  if (label !== p.availability) await q("update ops.products set availability = $2 where id = $1", [product, label]);
  await q(
    `insert into ops.stock_moves (product_id, change, balance, reason, order_id, document_id, created_by) values ($1,$2,$3,$4,$5,$6,$7)`,
    [product, change, left, reason, order ?? null, doc ?? null, user.id],
  );
}

/** Gives back whatever an order has taken so far, for a replaced waybill or a cancelled order. */
export async function giveBack(q: Query, user: User, order: Row, reason: string) {
  const taken = await q(
    "select product_id, sum(change) as n from ops.stock_moves where order_id = $1 group by product_id having sum(change) <> 0", [order.id],
  );
  for (const t of taken) await move(q, user, t.product_id, -Number(t.n), `${order.number}: ${reason}`, order.id);
}

/** Takes the goods on a signed waybill out of stock. Gives back the names it could not find in the product list. */
export async function takeForWaybill(q: Query, user: User, order: Row, doc: Row): Promise<string[]> {
  await giveBack(q, user, order, `waybill version ${doc.version} replaces the earlier one`);
  const missing: string[] = [];
  for (const item of JSON.parse(doc.content).items as { product: string; quantity: string }[]) {
    const quantity = Number(item.quantity);
    const [product] = await q(`select p.id, ${COUNTED} as counted from ops.products p where lower(p.name) = lower($1)`, [item.product.trim()]);
    if (!product) missing.push(item.product);
    else if (quantity > 0 && product.counted) await move(q, user, product.id, -quantity, `${order.number}: waybill ${doc.number} signed`, order.id, doc.id);
  }
  return missing;
}

const amount = (value: string | undefined) => {
  const n = Number((value ?? "").replaceAll(",", "").trim());
  return Number.isFinite(n) && (value ?? "").trim() !== "" ? Math.round(n * 1000) / 1000 : null;
};

/** Goods received, or the result of a count. */
export async function changeStock(database: Database, user: User, input: Input): Promise<string> {
  if (!keepsStock(user)) refuse("Only the warehouse and the director change stock.");
  return database.tx(async (q) => {
    const [p] = await q("select id, name, unit, stock from ops.products where id::text = $1 for update", [input.product_id ?? ""]);
    if (!p) refuse("Choose a product.");
    const note = optional(input, "note", 200);
    const n = amount(input.quantity);
    if (input.kind === "received") {
      if (n === null || n <= 0 || n > 10_000_000) refuse("Enter how many came in, such as 120.");
      await move(q, user, p.id, n!, `Received${note && `: ${note}`}`);
      return `Stock received: ${n} ${p.unit} of ${p.name}`;
    }
    if (input.kind === "count") {
      if (n === null || n < 0 || n > 10_000_000) refuse("Enter how many are in the store now, such as 95.");
      const change = n! - Number(p.stock);
      if (!change) refuse(`The list already says ${n} ${p.unit}.`);
      if (!note) refuse("Say why the count is different, such as \u201cmonthly count\u201d or \u201c3 cartons damaged\u201d.");
      await move(q, user, p.id, change, `Counted: ${note}`);
      return `Stock counted: ${p.name} set to ${n} ${p.unit} (${change > 0 ? "+" : ""}${change})`;
    }
    return refuse("Choose received or counted.");
  });
}

export async function stockList(q: Query) {
  return q(`select p.id, p.name, p.unit, p.stock, p.availability, ${COUNTED} as counted from ops.products p where p.active order by lower(p.name)`);
}

export async function stockMoves(q: Query, product?: string) {
  return q(
    `select m.*, p.name as product, p.unit, u.name as by_name, o.number as order_number
     from ops.stock_moves m join ops.products p on p.id = m.product_id left join ops.users u on u.id = m.created_by
     left join ops.orders o on o.id = m.order_id
     where ($1::text is null or m.product_id::text = $1) order by m.id desc limit 100`,
    [product ?? null],
  );
}

// ---------- sold but not yet supplied ----------

/** From approval of the item list until the waybill takes the goods out. */
const AWAITING = ["items_approved", "payment_confirmed", "invoice_review", "invoice_signed", "invoice_recorded", "goods_loaded", "waybill_review"];

/** Orders whose goods are sold but have not left the store, with their approved items. */
export async function unsupplied(q: Query, except?: string) {
  const rows = await q(
    `select distinct on (d.order_id) d.order_id, d.content, o.number, o.customer_name, o.status,
       (select i.number from ops.documents i where i.order_id = o.id and i.kind = 'invoice' and i.status = 'signed' order by i.version desc limit 1) as invoice
     from ops.documents d join ops.orders o on o.id = d.order_id
     where d.kind = 'item_list' and d.status = 'approved' and o.status = any($1) and o.id::text <> $2
       and coalesce((select sum(m.change) from ops.stock_moves m where m.order_id = o.id), 0) = 0
     order by d.order_id, d.version desc`,
    [AWAITING, except ?? ""],
  );
  return rows.map((r) => ({ ...r, items: JSON.parse(r.content).items as { product: string; quantity: string; unit: string }[] })) as (Row & {
    items: { product: string; quantity: string; unit: string }[];
  })[];
}

/** How much of each product (by lower-case name) is sold and still to be supplied. */
export async function owed(q: Query, except?: string) {
  const total = new Map<string, number>();
  for (const order of await unsupplied(q, except)) {
    for (const item of order.items) {
      const key = item.product.trim().toLowerCase();
      total.set(key, (total.get(key) ?? 0) + (Number(item.quantity) || 0));
    }
  }
  return total;
}

const show = (n: number) => n.toLocaleString("en-NG", { maximumFractionDigits: 3 });

/**
 * What an order asks for beyond what can be sold (stock less what is already sold) or supplied (what is
 * in the store). Products not on the product list are not checked.
 */
export async function shortages(q: Query, items: { product: string; quantity: string }[], mode: "sell" | "supply", order: string) {
  const promised = mode === "sell" ? await owed(q, order) : new Map<string, number>();
  const short: string[] = [];
  for (const item of items) {
    const [p] = await q(
      `select p.name, p.unit, p.stock,
         -coalesce((select sum(m.change) from ops.stock_moves m where m.product_id = p.id and m.order_id::text = $2), 0) as mine
       from ops.products p where lower(p.name) = lower($1) and ${COUNTED}`,
      [item.product.trim(), order],
    );
    if (!p) continue;
    const want = Number(item.quantity) || 0;
    // A new waybill version first gives back what the order took before.
    const there = Number(p.stock) + Number(p.mine);
    const free = mode === "sell" ? there - (promised.get(p.name.toLowerCase()) ?? 0) : there;
    if (want > free) short.push(`${p.name}: ${show(want)} ${p.unit} wanted, ${show(Math.max(free, 0))} ${mode === "sell" ? "free to sell" : "in the store"}`);
  }
  return short;
}
