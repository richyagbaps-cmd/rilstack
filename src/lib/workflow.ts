import { createHash } from "node:crypto";
import type { Database, Query, Row } from "./db.ts";
import { Refused, isDate, optional, refuse, text, type Input } from "./input.ts";
import { accrue, commissionOwed, commissionSettings, takeBack } from "./commission.ts";
import { giveBack, shortages, takeForWaybill } from "./stock.ts";
import { bankAccount, entryDate, nextNumber, post, reverse, vatWithin } from "./ledger.ts";
import { checkPassword } from "./passwords.ts";
import { deliveryFee, loadOf, rateFor } from "./delivery.ts";
import { notify } from "./notify.ts";
import { seller } from "./people.ts";
import {
  DOCS,
  GATES,
  SOURCES,
  canCancel,
  covers,
  has,
  kiloPrice,
  lineTotal,
  naira,
  parseNaira,
  parseQuantity,
  rolesOf,
  seesPrices,
  today,
  waitingOn,
  type DocKind,
  type DocStatus,
  type PricedItem,
  type RequestedItem,
  type Role,
  type Status,
  type User, discountOf } from "./rules.ts";

export { Refused, type Input };
/** Where a request came from, kept with signatures and history. */
export type From = { ip: string; agent: string };

// ---------- reading input ----------

function rows(input: Input): Input[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input.items ?? "[]");
  } catch {
    refuse("The items could not be read.");
  }
  if (!Array.isArray(parsed) || parsed.length === 0) refuse("Add at least one item.");
  if (parsed.length > 100) refuse("An order can have at most 100 items.");
  return parsed.map((r) => ({
    product: String(r?.product ?? ""),
    quantity: String(r?.quantity ?? ""),
    unit: String(r?.unit ?? ""),
    price: String(r?.price ?? ""),
  }));
}

function requestedItems(input: Input): RequestedItem[] {
  return rows(input).map((row, i) => {
    const product = text(row, "product", `Item ${i + 1}: product`);
    const milli =
      parseQuantity(row.quantity) ?? refuse(`${product}: enter a valid quantity.`);
    return { product, quantity: String(milli / 1000), unit: optional(row, "unit", 30) };
  });
}

function pricedItems(input: Input): { items: PricedItem[]; total: number; subtotal?: number; discount?: { label: string; amount: number } } {
  const raw = rows(input);
  const items = requestedItems(input).map((item, i) => {
    const price =
      parseNaira(raw[i].price) || refuse(`${item.product}: enter a valid unit price.`);
    return {
      ...item,
      unit_price: price,
      line_total: lineTotal(parseQuantity(item.quantity)!, price),
    };
  });
  const subtotal = items.reduce((sum, item) => sum + item.line_total, 0);
  if (!Number.isSafeInteger(subtotal)) refuse("The order total is too large.");
  const discount = discountOf(input.discount ?? "", subtotal);
  if (discount && "error" in discount) refuse(discount.error);
  if (!discount) return { items, total: subtotal };
  return { items, subtotal, discount, total: subtotal - discount.amount };
}

function details(input: Input) {
  const fulfilment = input.fulfilment === "pickup" ? "pickup" : "delivery";
  const state = fulfilment === "pickup" ? "" : (rateFor(input.delivery_state || "Lagos")?.state ?? refuse("Choose the state for delivery."));
  return {
    delivery_state: state,
    customer_name: text(input, "customer_name", "Customer name"),
    customer_phone: text(input, "customer_phone", "Customer phone", 40),
    fulfilment,
    address:
      fulfilment === "delivery"
        ? text(input, "address", "Delivery address", 500)
        : optional(input, "address", 500),
    notes: optional(input, "notes"),
  };
}

// ---------- writing ----------

/** Same content always gives the same text, whatever order the keys are in. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export const documentHash = (
  kind: string,
  number: string,
  version: number,
  content: string,
) =>
  createHash("sha256")
    .update([kind, number, version, content].join("\n"))
    .digest("hex");

/** The only way an order changes state: the event and the state move together. */
async function log(
  q: Query,
  user: User,
  order: Row,
  action: string,
  to: Status,
  note = "",
  doc?: Row,
) {
  await q(
    `insert into ops.events (order_id, action, actor_id, actor_name, actor_role, from_status, to_status,
       note, document_id, doc_kind, doc_version, doc_hash, ip)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [
      order.id, action, user.id, user.name, user.role, order.status, to, note,
      doc?.id ?? null, doc?.kind ?? null, doc?.version ?? null, doc?.hash ?? null,
      order.from_ip ?? "",
    ],
  );
  // Recording money does not restart the clock for whoever the order is waiting on.
  const restart = order.status !== to || !/^(payment_|attribution_)/.test(action);
  await q(
    "update ops.orders set status = $2, waiting_since = case when $3 then now() else waiting_since end where id = $1",
    [order.id, to, restart],
  );
  order.status = to;
}

const latest = async (q: Query, orderId: string, kind: DocKind): Promise<Row | undefined> =>
  (
    await q(
      "select * from ops.documents where order_id = $1 and kind = $2 order by version desc limit 1",
      [orderId, kind],
    )
  )[0];

async function newVersion(
  q: Query,
  user: User,
  orderId: string,
  kind: DocKind,
  content: object,
  amending = false,
) {
  const previous = await latest(q, orderId, kind);
  const final = previous?.status === "signed" || previous?.status === "approved";
  if (final && !amending) refuse(`The ${DOCS[kind].toLowerCase()} is already final.`);
  // Final and rejected versions keep their mark; a queried one is replaced.
  if (previous && !final && previous.status !== "rejected") {
    await q("update ops.documents set status = 'superseded' where id = $1", [previous.id]);
  }
  const prefix = { item_list: "LST", invoice: "INV", waybill: "WBL" }[kind];
  const number: string = previous?.number ?? (await nextNumber(q, prefix));
  const version = (previous?.version ?? 0) + 1;
  const body = canonical(content);
  const [doc] = await q(
    `insert into ops.documents (order_id, kind, version, number, content, hash, status, created_by)
     values ($1,$2,$3,$4,$5,$6,'in_review',$7) returning *`,
    [orderId, kind, version, number, body, documentHash(kind, number, version, body), user.id],
  );
  return doc;
}

// ---------- document contents ----------

async function approvedItems(q: Query, orderId: string) {
  const list = await latest(q, orderId, "item_list");
  if (list?.status !== "approved") return refuse("The item list has not been approved.");
  const content = JSON.parse(list.content) as {
    items: PricedItem[]; total: number; subtotal?: number; discount?: { label: string; amount: number }; delivery?: { label: string; amount: number };
  };
  return { ...content, source: `${list.number} v${list.version}` };
}

/** The part of a total that carries VAT: goods marked "VAT applies", less their share of any discount. */
async function vatable(q: Query, list: { items: PricedItem[]; total: number; subtotal?: number; delivery?: { amount: number } }) {
  // Delivery is a charge on top of the goods; VAT is worked out on the goods.
  const net = list.total - (list.delivery?.amount ?? 0);
  const exempt = new Set((await q("select lower(name) as name from ops.products where not vat")).map((r) => r.name as string));
  if (!exempt.size) return net;
  const goods = list.items.reduce((t, i) => t + i.line_total, 0);
  const taxed = list.items.filter((i) => !exempt.has(i.product.toLowerCase())).reduce((t, i) => t + i.line_total, 0);
  return goods ? Math.round((net * taxed) / goods) : 0;
}

// The lines and total always come from the approved list, never from the form.
async function invoiceContent(q: Query, order: Row, input: Input) {
  const approved = await approvedItems(q, order.id);
  return {
    order: order.number,
    item_list: approved.source,
    bill_to: text(input, "bill_to", "Bill to"),
    bill_address: optional(input, "bill_address", 500),
    notes: optional(input, "notes"),
    items: approved.items,
    ...(approved.discount && { subtotal: approved.subtotal, discount: approved.discount }),
    ...(approved.delivery && { delivery: approved.delivery }),
    total: approved.total,
    ...(await vatWithin(q, await vatable(q, approved))),
  };
}

async function waybillContent(q: Query, order: Row, input: Input) {
  const { items } = await approvedItems(q, order.id);
  const pickup = order.fulfilment === "pickup";
  // The warehouse cannot open the invoice, but the waybill names it for reference.
  const invoice = await latest(q, order.id, "invoice");
  return {
    order: order.number,
    ...(invoice && { invoice: invoice.number as string }),
    method: order.fulfilment,
    customer_name: order.customer_name,
    customer_phone: order.customer_phone,
    address: order.address,
    items: items.map(({ product, quantity, unit }) => ({ product, quantity, unit })),
    person: text(input, "person", pickup ? "Name of the person collecting" : "Driver name"),
    person_phone: text(input, "person_phone", "Phone", 40),
    vehicle: pickup
      ? optional(input, "vehicle", 100)
      : text(input, "vehicle", "Vehicle number", 100),
    notes: optional(input, "notes"),
  };
}

/** The priced list plus delivery, worked out from the order's state and the cartons and bags on the list. */
async function itemListContent(c: Context) {
  const list = pricedItems(c.input);
  const units = new Map(
    (await c.q("select lower(name) as name, unit, unit_kg from ops.products where deleted_at is null")).map((r) => [
      r.name as string, { unit: r.unit as string, kg: r.unit_kg ? Number(r.unit_kg) : null },
    ]),
  );
  const [brought] = await c.q("select role from ops.users where id = $1", [c.order.attributed_to]);
  const quote = deliveryFee(
    { pickup: c.order.fulfilment === "pickup", state: c.order.delivery_state || "Lagos" },
    loadOf(list.items, units),
    { nightWeekend: c.input.night_weekend === "1", stops: Number(c.input.extra_stops) || 0, salesRep: brought?.role === "marketing_officer" },
  );
  if ("error" in quote) return refuse(quote.error);
  return { ...list, delivery: { label: quote.label, amount: quote.amount }, total: list.total + quote.amount };
}

async function contentFor(kind: DocKind, c: Context): Promise<object> {
  if (kind === "item_list") return itemListContent(c);
  if (kind === "invoice") return invoiceContent(c.q, c.order, c.input);
  return waybillContent(c.q, c.order, c.input);
}

async function paidSoFar(q: Query, orderId: string): Promise<number> {
  const [row] = await q(
    "select coalesce(sum(amount_kobo), 0) as paid from ops.payments where order_id = $1 and voided_at is null",
    [orderId],
  );
  return Number(row.paid);
}

// ---------- placing an order ----------

export async function createOrder(
  database: Database,
  user: User,
  input: Input,
): Promise<string> {
  const source = Object.keys(SOURCES).find((key) => has(user, SOURCES[key]));
  if (!source) return refuse("Your role cannot submit orders.");
  const d = details(input);
  const items = requestedItems(input);
  return database.tx(async (q) => {
    // Every order belongs to whoever brought it, who is usually the person typing it.
    const owner = input.attributed_to && input.attributed_to !== user.id ? await seller(q, input.attributed_to, input) : user;
    const number = await nextNumber(q, "ORD");
    const [order] = await q(
      `insert into ops.orders (number, source, submitted_by, customer_name, customer_phone,
         fulfilment, address, notes, requested_items, status, attributed_to, delivery_state)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'submitted',$10,$11) returning id`,
      [
        number, source, user.id, d.customer_name, d.customer_phone,
        d.fulfilment, d.address, d.notes, JSON.stringify(items), owner.id, d.delivery_state,
      ],
    );
    await log(q, { ...user, role: SOURCES[source] }, { id: order.id, status: null }, "submitted", "submitted",
      owner.id === user.id ? "" : `Sale brought by ${owner.name}`);
    await notify(q, { roles: ["director", "marketing_manager"], except: user.id }, "order",
      `New order ${number} from ${d.customer_name}, placed by ${user.name}`, `/staff/orders/${order.id}`);
    return order.id as string;
  });
}

const WEBSITE = "website@system.invalid";

/**
 * An order typed by a customer on the public website. Prices come from the price list, never from the
 * customer, and it waits for the marketing manager like any other until someone confirms it.
 */
export async function createWebOrder(database: Database, input: Input) {
  const d = details(input);
  if (d.customer_phone.replace(/\D/g, "").length < 7) refuse("Enter a phone number we can call you on.");
  const wanted = requestedItems(input);
  return database.tx(async (q) => {
    const list = await q("select * from ops.public_products where price_kobo is not null");
    let total = 0;
    const items = wanted.map((w) => {
      const p = list.find((row) => row.name === w.product);
      if (!p) return refuse(`${w.product} is no longer on the price list. Reload the page.`);
      if (p.availability === "out") refuse(`${p.name} is out of stock.`);
      const kilos = w.unit === "kg" && p.unit !== "kg";
      if (kilos ? !p.unit_kg : w.unit !== p.unit) refuse(`Choose how to buy ${p.name}.`);
      const milli = parseQuantity(w.quantity)!;
      if (!kilos && milli % 1000) refuse(`${p.name}: order whole ${p.unit}s, or buy by the kilo.`);
      if (milli > 10_000_000) refuse(`For that much ${p.name}, please call us.`);
      const price = kilos ? kiloPrice(Number(p.price_kobo), Number(p.unit_kg)) : Number(p.price_kobo);
      total += lineTotal(milli, price);
      return { ...w, price: (price / 100).toFixed(2) };
    });
    if (String(total) !== input.total) refuse("Our prices have changed. Reload the page to see the new total.");
    // Orders belong to somebody; this one cannot log in.
    const [site] = await q(
      `insert into ops.users (name, email, role, password_hash, active)
       values ('A customer on the website', $1, 'field_marketer', '-', false)
       on conflict (email) do update set active = false returning *`,
      [WEBSITE],
    );
    const number = await nextNumber(q, "ORD");
    const [order] = await q(
      `insert into ops.orders (number, source, submitted_by, customer_name, customer_phone,
         fulfilment, address, notes, requested_items, status, delivery_state)
       values ($1,'website',$2,$3,$4,$5,$6,$7,$8,'submitted',$9) returning id`,
      [number, site.id, d.customer_name, d.customer_phone, d.fulfilment, d.address, d.notes, JSON.stringify(items), d.delivery_state],
    );
    await log(q, site as User, { id: order.id, status: null }, "submitted", "submitted");
    await notify(q, { roles: ["director", "marketing_manager"] }, "order", `New website order ${number} from ${d.customer_name}`, `/staff/orders/${order.id}`);
    return { id: order.id as string, number, total };
  });
}

// ---------- everything that happens to an order afterwards ----------

type Context = { q: Query; user: User; order: Row; input: Input; from: From };
type Step = { role: Role; from: Status[]; run: (c: Context) => Promise<void> };

/** Saves corrected customer details and describes what changed, for the history. */
async function updateDetails({ q, order, input }: Context) {
  const next: Input = details(input);
  const changed = Object.keys(next).filter((key) => next[key] !== order[key]);
  if (changed.length) {
    await q(
      `update ops.orders set customer_name = $2, customer_phone = $3, fulfilment = $4,
         address = $5, notes = $6, delivery_state = $7 where id = $1`,
      [order.id, next.customer_name, next.customer_phone, next.fulfilment, next.address, next.notes, next.delivery_state],
    );
  }
  return changed
    .map((key) => `${key.replace("_", " ")} changed from "${order[key]}" to "${next[key]}"`)
    .join("; ");
}

/** Nothing is accepted until the sale belongs to somebody. From then on only the director can change it. */
async function settleSeller({ q, order, input, user }: Context) {
  // Whoever placed the order brought the sale; only the director may say otherwise.
  if (order.attributed_to && input.attributed_to && input.attributed_to !== order.attributed_to && !has(user, "director")) {
    refuse("Only the director can change who brought this sale.");
  }
  const owner = await seller(q, input.attributed_to || order.attributed_to || "", input);
  await q("update ops.orders set attributed_to = $2, attribution_locked_at = now() where id = $1", [order.id, owner.id]);
  return owner.id === order.attributed_to ? "" : `sale brought by ${owner.name}`;
}
const accepting = async (c: Context) =>
  [await settleSeller(c), await updateDetails(c)].filter(Boolean).join("; ");

/** The document on screen must be the one being decided on. */
async function reviewed({ q, order, input }: Context) {
  const { kind } = GATES[order.status as Status]!;
  const doc = await latest(q, order.id, kind);
  if (doc?.status !== "in_review") return refuse("This document is not waiting for review.");
  if (input.document_id !== doc.id || input.hash !== doc.hash) {
    return refuse("This document has changed. Reload the page and review the new version.");
  }
  if (documentHash(doc.kind, doc.number, doc.version, doc.content) !== doc.hash) {
    return refuse("This document does not match its hash and cannot be used.");
  }
  return doc;
}

const submitDocument = (role: Role, from: Status, kind: DocKind, to: Status): Step => ({
  role,
  from: [from],
  run: async (c) => {
    const doc = await newVersion(c.q, c.user, c.order.id, kind, await contentFor(kind, c));
    await log(c.q, c.user, c.order, `${kind}_submitted`, to, "", doc);
  },
});

const reviseDocument = (role: Role, status: Status): Step => ({
  role,
  from: [status],
  run: async (c) => {
    const { kind } = GATES[status]!;
    const doc = await latest(c.q, c.order.id, kind);
    if (doc?.status !== "queried" && doc?.status !== "rejected") {
      return refuse("This document is with the director and cannot be changed now.");
    }
    const queried = doc.status === "queried";
    const note = queried
      ? text(c.input, "note", "An answer", 2000)
      : optional(c.input, "note", 2000);
    const content = await contentFor(kind, c);
    if (queried && canonical(content) === doc.content) {
      await c.q("update ops.documents set status = 'in_review' where id = $1", [doc.id]);
      return log(c.q, c.user, c.order, "query_answered", status, note, doc);
    }
    const next = await newVersion(c.q, c.user, c.order.id, kind, content);
    const action = queried ? "query_answered_with_revision" : `${kind}_revised`;
    return log(c.q, c.user, c.order, action, status, note, next);
  },
});

/** A final document is never edited: a new version goes back through its gate. */
const amendDocument = (role: Role, from: Status, kind: DocKind, gate: Status): Step => ({
  role,
  from: [from],
  run: async (c) => {
    const note = text(c.input, "note", "A reason for the change", 2000);
    const doc = await newVersion(c.q, c.user, c.order.id, kind, await contentFor(kind, c), true);
    await log(c.q, c.user, c.order, `${kind}_amended`, gate, note, doc);
  },
});

/** The money for an order enters the ledger when it is confirmed, never before. */
async function postPayment(c: Context, payment: Row, credit: string) {
  const amount = Number(payment.amount_kobo);
  // Paid out of a seller's commission: what the business owes them goes down instead of cash coming in.
  const [payout] = payment.method === "commission"
    ? await c.q("select p.*, u.name from ops.commission_payouts p join ops.users u on u.id = p.user_id where p.payment_id = $1", [payment.id])
    : [];
  const tax = payout ? Number(payout.withheld_kobo) : 0;
  const date = await entryDate(c.q, payment.paid);
  const entry = await post(c.q, c.user, {
    date,
    memo: payout
      ? `Payment for ${c.order.number}, ${c.order.customer_name}, from ${payout.name}'s commission (${payout.number})`
      : `Payment for ${c.order.number}, ${c.order.customer_name}`,
    source_type: "payment",
    source_id: c.order.id,
    lines: payout
      ? [{ account: "2300", debit: amount + tax }, ...(tax ? [{ account: "2310", credit: tax }] : []), { account: credit, credit: amount }]
      : [{ account: payment.account ?? (payment.method === "cash" ? "1000" : "1010"), debit: amount }, { account: credit, credit: amount }],
  });
  await c.q("update ops.payments set entry_id = $2 where id = $1", [payment.id, entry]);
  if (payout) {
    await c.q("update ops.commission_payouts set status = 'paid', paid_on = $2, paid_by = $3, entry_id = $4 where id = $1",
      [payout.id, date, c.user.id, entry]);
  }
}

/**
 * Sets aside commission to pay for this order. Commission can buy goods all year; it is paid out in cash only at the
 * year end. The director and the accountant can spend anyone's; everyone else only their own, on an order of theirs.
 */
async function commissionPayment(c: Context, amount: number) {
  const office = has(c.user, "director", "accountant");
  if (!office && c.order.submitted_by !== c.user.id && c.order.attributed_to !== c.user.id) {
    refuse("You can only use your commission on an order you placed or brought in.");
  }
  const who = office ? c.input.commission_from || c.order.attributed_to || c.order.submitted_by : c.user.id;
  await c.q("lock table ops.commission_payouts in exclusive mode");
  const year = Number(today().slice(0, 4));
  const [person] = await commissionOwed(c.q, year, who);
  if (!person) refuse("That person has no commission.");
  const { withholding } = await commissionSettings(c.q);
  // Tax is withheld on commission however it is paid, so the payment is what is left after tax.
  const tax = withholding ? Math.round((amount * withholding) / (100 - withholding) / 100) * 100 : 0;
  if (amount + tax > person!.owed) {
    refuse(`${person!.name} has ${naira(Math.max(person!.owed, 0))} of commission${tax ? " before tax" : ""}, which is not enough for this payment.`);
  }
  return { person: person!, year, tax };
}

/** Pays everything still owed on an order out of the user's own commission, without showing them the price. */
async function payWithCommission(c: Context) {
  if (!PAYABLE.includes(c.order.status) || c.order.refund_request) refuse("This order cannot be paid for now.");
  const owed = (await approvedItems(c.q, c.order.id)).total - (await paidSoFar(c.q, c.order.id));
  if (owed <= 0) refuse("This order is already paid for.");
  const own = { ...c, input: { amount: (owed / 100).toFixed(2), method: "commission", commission_from: c.user.id, paid_on: today() } };
  const [person] = await commissionOwed(c.q, Number(today().slice(0, 4)), c.user.id);
  if (!person || person.owed < owed) refuse("Your commission is not enough to pay for all of this order.");
  return STEPS.record_payment.run(own);
}

async function postUnposted(c: Context) {
  const waiting = await c.q(
    `select *, paid_on::text as paid from ops.payments
     where order_id = $1 and voided_at is null and entry_id is null order by created_at`,
    [c.order.id],
  );
  for (const payment of waiting) await postPayment(c, payment, "2100");
}

const PAYABLE: Status[] = [
  "items_approved", "payment_confirmed", "invoice_review", "invoice_signed", "invoice_recorded",
  "goods_loaded", "waybill_review", "waybill_signed", "dispatched", "picked_up", "completed",
];

/** Cost of the goods that left, for every product whose cost is known. */
async function postGoods(c: Context) {
  const { items } = await approvedItems(c.q, c.order.id);
  let cost = 0;
  const unknown: string[] = [];
  for (const item of items) {
    const [product] = await c.q(
      `select cost_kobo, case when lower(unit) = lower($2) then 1 else unit_kg end as size from ops.products
       where lower(name) = lower($1) and (lower(unit) = lower($2) or (lower($2) = 'kg' and unit_kg is not null))`,
      [item.product, item.unit],
    );
    if (product?.cost_kobo) {
      cost += Math.round(lineTotal(parseQuantity(item.quantity)!, Number(product.cost_kobo)) / Number(product.size));
    }
    else unknown.push(item.product);
  }
  await post(c.q, c.user, {
    date: await entryDate(c.q),
    memo: `Goods for ${c.order.number}${unknown.length ? `. No cost set for: ${unknown.join(", ")}` : ""}`,
    source_type: "goods",
    source_id: c.order.id,
    lines: [{ account: "5000", debit: cost }, { account: "1200", credit: cost }],
  });
}

const sendBack = (to: "queried" | "rejected", label: string): Step => ({
  role: "director",
  from: ["item_list_review", "invoice_review", "waybill_review"],
  run: async (c) => {
    const doc = await reviewed(c);
    const note = text(c.input, "note", label, 2000);
    await c.q("update ops.documents set status = $2 where id = $1", [doc.id, to]);
    await log(c.q, c.user, c.order, `${doc.kind}_${to}`, c.order.status, note, doc);
  },
});

/** Selling or supplying more than the stock allows needs the director to say so, and it is written in the history. */
async function overriding(c: Context, items: { product: string; quantity: string }[], mode: "sell" | "supply") {
  const short = await shortages(c.q, items, mode, c.order.id);
  if (!short.length) return "";
  if (c.input.override !== "on") {
    refuse(`Not enough stock. ${short.join("; ")}. Tick \u201c${mode === "sell" ? "Approve the sale anyway" : "Supply anyway"}\u201d to go ahead.`);
  }
  return `${mode === "sell" ? "Sale approved" : "Supply signed"} with stock short (director's decision): ${short.join("; ")}`;
}

const STEPS: Record<string, Step> = {
  accept: {
    role: "marketing_manager",
    from: ["submitted"],
    run: async (c) =>
      log(c.q, c.user, c.order, "accepted", "accepted", await accepting(c)),
  },
  return: {
    role: "marketing_manager",
    from: ["submitted"],
    run: (c) => {
      if (c.order.source === "website") {
        refuse("A website customer cannot correct an order here. Call them and correct it yourself, or cancel it.");
      }
      return log(c.q, c.user, c.order, "returned", "returned", text(c.input, "note", "A reason", 2000));
    },
  },
  accept_items: {
    role: "marketing_manager",
    from: ["submitted"],
    run: async (c) => {
      const content = await contentFor("item_list", c);
      await log(c.q, c.user, c.order, "accepted", "accepted", await accepting(c));
      const doc = await newVersion(c.q, c.user, c.order.id, "item_list", content);
      await log(c.q, c.user, c.order, "item_list_submitted", "item_list_review", "", doc);
    },
  },
  amend_items: amendDocument("marketing_manager", "items_approved", "item_list", "item_list_review"),
  amend_invoice: amendDocument("accountant", "invoice_signed", "invoice", "invoice_review"),
  amend_waybill: amendDocument("warehouse", "waybill_signed", "waybill", "waybill_review"),
  submit_items: submitDocument("marketing_manager", "accepted", "item_list", "item_list_review"),
  revise_items: reviseDocument("marketing_manager", "item_list_review"),

  query: sendBack("queried", "A question"),
  reject: sendBack("rejected", "A reason"),
  approve: {
    role: "director",
    from: ["item_list_review"],
    run: async (c) => {
      const doc = await reviewed(c);
      const short = await overriding(c, JSON.parse(doc.content).items, "sell");
      await c.q("update ops.documents set status = 'approved' where id = $1", [doc.id]);
      await c.q("update ops.orders set items_approved_at = now() where id = $1", [c.order.id]);
      await log(c.q, c.user, c.order, "item_list_approved", "items_approved", short, doc);
    },
  },
  sign: {
    role: "director",
    from: ["invoice_review", "waybill_review"],
    run: async (c) => {
      const doc = await reviewed(c);
      const short = doc.kind === "waybill" ? await overriding(c, JSON.parse(doc.content).items, "supply") : "";
      await c.q("update ops.documents set status = 'signed' where id = $1", [doc.id]);
      await c.q(
        `insert into ops.signatures (document_id, version, hash, signer_id, signer_name, signer_role, ip, user_agent)
         values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          doc.id, doc.version, doc.hash, c.user.id, c.user.name,
          has(c.user, "director") ? "director" : "stand-in", c.from.ip, c.from.agent,
        ],
      );
      const to: Status = doc.kind === "invoice" ? "invoice_signed" : "waybill_signed";
      // Goods leave the stock list the moment the waybill is signed.
      const missing = doc.kind === "waybill" ? await takeForWaybill(c.q, c.user, c.order, doc) : [];
      const note = [short, missing.length && `Not on the stock list, so not taken out: ${missing.join(", ")}`].filter(Boolean).join(". ");
      await log(c.q, c.user, c.order, to, to, note, doc);
    },
  },

  record_payment: {
    role: "accountant",
    from: PAYABLE,
    run: async (c) => {
      const amount = parseNaira(c.input.amount ?? "") || refuse("Enter a valid amount.");
      const method = c.input.method ?? "";
      if (!["cash", "transfer", "pos", "cheque", "commission"].includes(method)) refuse("Choose a payment method.");
      const commission = method === "commission" ? await commissionPayment(c, amount) : null;
      const reference = commission
        ? await nextNumber(c.q, "COM")
        : method === "cash"
          ? optional(c.input, "reference", 100)
          : text(c.input, "reference", "A reference number", 100);
      const paidOn = c.input.paid_on ?? "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || Number.isNaN(Date.parse(paidOn))) {
        refuse("Enter the payment date.");
      }
      if (paidOn > today()) refuse("The payment date cannot be in the future.");
      if (reference && !commission) {
        const used = await c.q(
          `select 1 from ops.payments
           where method = $1 and lower(reference) = lower($2) and voided_at is null`,
          [method, reference],
        );
        if (used.length) refuse("That reference number has already been recorded.");
      }
      // After confirmation, what comes in is the rest of a part-payment.
      const later = c.order.status !== "items_approved";
      if (later) {
        const owed = (await approvedItems(c.q, c.order.id)).total - (await paidSoFar(c.q, c.order.id));
        if (amount > owed) refuse(`Only ${naira(Math.max(owed, 0))} is still owed on this order.`);
      }
      const account = commission ? "2300" : await bankAccount(c.q, c.input.account || (method === "cash" ? "1000" : "1010"));
      const [payment] = await c.q(
        `insert into ops.payments (order_id, amount_kobo, method, reference, paid_on, recorded_by, account)
         values ($1,$2,$3,$4,$5,$6,$7) returning *, paid_on::text as paid`,
        [c.order.id, amount, method, reference, paidOn, c.user.id, account],
      );
      if (commission) {
        await c.q(
          `insert into ops.commission_payouts (number, year, user_id, amount_kobo, withheld_kobo, approved_by, payment_id)
           values ($1,$2,$3,$4,$5,$6,$7)`,
          [reference, commission.year, commission.person.id, amount + commission.tax, commission.tax, c.user.id, payment.id],
        );
      }
      if (later) await postPayment(c, payment, c.order.released_at ? "1100" : "2100");
      const ref = commission ? ` of ${commission.person.name}, ${reference}` : reference ? `, ref ${reference}` : "";
      await log(c.q, c.user, c.order, "payment_recorded", c.order.status,
        `${naira(amount)} by ${method}${ref}, paid ${paidOn}`);
    },
  },
  void_payment: {
    role: "accountant",
    from: PAYABLE,
    run: async (c) => {
      const note = text(c.input, "note", "A reason", 2000);
      // Money already confirmed, or set against the invoice, cannot be voided on its own.
      const [payment] = await c.q(
        `update ops.payments p set voided_at = now() from ops.orders o
         where p.id::text = $1 and p.order_id = $2 and p.voided_at is null and o.id = p.order_id
           and (o.payment_confirmed_at is null or p.created_at > coalesce(o.released_at, o.payment_confirmed_at))
         returning p.*`,
        [c.input.payment_id ?? "", c.order.id],
      );
      if (!payment) return refuse("That payment is already confirmed and cannot be voided.");
      if (payment.entry_id) await reverse(c.q, c.user, [payment.entry_id], `Payment voided: ${note}`);
      // Commission set aside for, or spent on, this payment goes back to the seller.
      await c.q("update ops.commission_payouts set status = 'cancelled', paid_on = null where payment_id = $1 and status <> 'cancelled'", [payment.id]);
      await log(c.q, c.user, c.order, "payment_voided", c.order.status,
        `${naira(Number(payment.amount_kobo))} by ${payment.method}: ${note}`);
    },
  },
  confirm_payment: {
    role: "accountant",
    from: ["items_approved"],
    run: async (c) => {
      const { total } = await approvedItems(c.q, c.order.id);
      const paid = await paidSoFar(c.q, c.order.id);
      if (!paid) refuse("Record a payment first.");
      const note = optional(c.input, "note", 2000);
      if (paid !== total && !note) {
        refuse(
          `Payments recorded (${naira(paid)}) do not match the approved total (${naira(total)}). Write a note to go ahead.`,
        );
      }
      await postUnposted(c);
      await c.q("update ops.orders set payment_confirmed_at = now() where id = $1", [c.order.id]);
      await log(c.q, c.user, c.order, "payment_confirmed", "payment_confirmed",
        paid === total ? naira(paid) : `${naira(paid)} of ${naira(total)}: ${note}`);
    },
  },
  submit_invoice: submitDocument("accountant", "payment_confirmed", "invoice", "invoice_review"),
  revise_invoice: reviseDocument("accountant", "invoice_review"),
  record_invoice: {
    role: "accountant",
    from: ["invoice_signed"],
    run: async (c) => {
      const invoice = (await latest(c.q, c.order.id, "invoice"))!;
      const { total, tax = 0, delivery } = JSON.parse(invoice.content) as { total: number; tax?: number; delivery?: { amount: number } };
      const carriage = delivery?.amount ?? 0;
      // The sale happened on the day the invoice was signed.
      const [signed] = await c.q(
        "select (signed_at at time zone 'Africa/Lagos')::date::text as day from ops.signatures where document_id = $1", [invoice.id],
      );
      const soldOn = await entryDate(c.q, signed.day);
      const common = { date: soldOn, source_id: c.order.id as string };
      await post(c.q, c.user, {
        ...common,
        memo: `Invoice ${invoice.number}, ${c.order.customer_name}`,
        source_type: "invoice",
        lines: [
          { account: "1100", debit: total },
          { account: "4000", credit: total - tax - carriage },
          ...(carriage ? [{ account: "4100", credit: carriage }] : []),
          { account: "2200", credit: tax },
        ],
      });
      const advance = Math.min(await paidSoFar(c.q, c.order.id), total);
      await post(c.q, c.user, {
        ...common,
        memo: `Advance applied to ${invoice.number}, ${c.order.customer_name}`,
        source_type: "advance",
        lines: [{ account: "2100", debit: advance }, { account: "1100", credit: advance }],
      });
      await c.q("update ops.orders set released_at = now(), sold_on = $2 where id = $1", [c.order.id, soldOn]);
      await accrue(c.q, c.user, { order: c.order, invoice, soldOn });
      await log(c.q, c.user, c.order, "invoice_recorded", "invoice_recorded");
    },
  },

  load_goods: {
    role: "warehouse",
    from: ["invoice_recorded"],
    run: (c) => log(c.q, c.user, c.order, "goods_loaded", "goods_loaded", optional(c.input, "note")),
  },
  submit_waybill: submitDocument("warehouse", "goods_loaded", "waybill", "waybill_review"),
  revise_waybill: reviseDocument("warehouse", "waybill_review"),
  release: {
    role: "warehouse",
    from: ["waybill_signed"],
    run: async (c) => {
      await postGoods(c);
      const to: Status = c.order.fulfilment === "pickup" ? "picked_up" : "dispatched";
      return log(c.q, c.user, c.order, to, to, optional(c.input, "note"));
    },
  },
  complete: {
    role: "warehouse",
    from: ["dispatched", "picked_up"],
    run: (c) => log(c.q, c.user, c.order, "completed", "completed", optional(c.input, "note")),
  },

  request_refund: {
    role: "accountant",
    from: ["payment_confirmed", "invoice_review"],
    run: async (c) => {
      const note = text(c.input, "note", "A reason", 2000);
      await c.q("update ops.orders set refund_request = $2 where id = $1", [c.order.id, note]);
      await log(c.q, c.user, c.order, "refund_requested", c.order.status, note);
    },
  },
  decline_refund: {
    role: "director",
    from: ["payment_confirmed", "invoice_review"],
    run: async (c) => {
      if (!c.order.refund_request) refuse("No refund has been asked for.");
      const note = text(c.input, "note", "A reason", 2000);
      await c.q("update ops.orders set refund_request = null where id = $1", [c.order.id]);
      await log(c.q, c.user, c.order, "refund_declined", c.order.status, note);
    },
  },
  pay_refund: {
    role: "accountant",
    from: ["cancelled"],
    run: async (c) => {
      const left = (await paidSoFar(c.q, c.order.id)) - (await refunded(c.q, c.order.id));
      const amount = parseNaira(c.input.amount ?? "") || refuse("Enter a valid amount.");
      if (amount > left) refuse(`Only ${naira(left)} is left to refund.`);
      const account = await bankAccount(c.q, c.input.account ?? "");
      const reference = optional(c.input, "reference", 100);
      const date = await entryDate(c.q);
      const entry = await post(c.q, c.user, {
        date,
        memo: `Refund for ${c.order.number}, ${c.order.customer_name}`,
        source_type: "refund",
        source_id: c.order.id,
        lines: [{ account: "2100", debit: amount }, { account, credit: amount }],
      });
      await c.q(
        `insert into ops.refunds (order_id, amount_kobo, account, reference, paid_on, recorded_by, entry_id)
         values ($1,$2,$3,$4,$5,$6,$7)`,
        [c.order.id, amount, account, reference, date, c.user.id, entry],
      );
      await c.q("update ops.orders set refund_due = $2 where id = $1", [c.order.id, amount < left]);
      const ref = reference ? `, ref ${reference}` : "";
      await log(c.q, c.user, c.order, "refund_paid", "cancelled", naira(amount) + ref);
    },
  },
};

async function refunded(q: Query, orderId: string): Promise<number> {
  const [row] = await q(
    "select coalesce(sum(amount_kobo), 0) as total from ops.refunds where order_id = $1",
    [orderId],
  );
  return Number(row.total);
}

async function resubmit(c: Context) {
  if (c.order.status !== "returned" || !(c.order.submitted_by === c.user.id || has(c.user, "director"))) {
    refuse("This order cannot be resubmitted.");
  }
  if (c.order.submitted_by !== c.user.id) c.user = { ...c.user, role: "director" };
  const items = JSON.stringify(requestedItems(c.input));
  const changes = [await updateDetails(c)];
  if (c.input.attributed_to && c.input.attributed_to !== c.order.attributed_to) {
    if (c.order.attributed_to && !has(c.user, "director")) refuse("Only the director can change who brought this sale.");
    const owner = await seller(c.q, c.input.attributed_to, c.input);
    await c.q("update ops.orders set attributed_to = $2 where id = $1", [c.order.id, owner.id]);
    changes.push(`sale brought by ${owner.name}`);
  }
  if (items !== c.order.requested_items) {
    await c.q("update ops.orders set requested_items = $2 where id = $1", [c.order.id, items]);
    changes.push("items changed");
  }
  await log(c.q, c.user, c.order, "resubmitted", "submitted", changes.filter(Boolean).join("; "));
}

/** After acceptance a sale changes hands only by the director, with a reason, and its commission moves with it. */
async function reattribute(c: Context) {
  if (!has(c.user, "director")) refuse("Only the director can change who brought a sale.");
  if (!c.order.attribution_locked_at || c.order.status === "cancelled") refuse("This can be changed only on an accepted order.");
  const owner = await seller(c.q, c.input.attributed_to ?? "", c.input);
  if (owner.id === c.order.attributed_to) refuse("The sale already belongs to that person.");
  const reason = text(c.input, "note", "A reason", 2000);
  const [before] = await c.q("select name from ops.users where id = $1", [c.order.attributed_to]);
  await c.q("update ops.orders set attributed_to = $2, attribution_note = $3 where id = $1", [c.order.id, owner.id, reason]);
  if (c.order.sold_on) {
    await takeBack(c.q, c.user, c.order, `Sale moved to ${owner.name}: ${reason}`);
    const invoice = (await latest(c.q, c.order.id, "invoice"))!;
    const [{ day }] = await c.q("select sold_on::text as day from ops.orders where id = $1", [c.order.id]);
    await accrue(c.q, c.user, { order: { ...c.order, attributed_to: owner.id }, invoice, soldOn: day });
  }
  c.user = { ...c.user, role: "director" };
  await log(c.q, c.user, c.order, "attribution_changed", c.order.status, `From ${before?.name ?? "nobody"} to ${owner.name}: ${reason}`);
}

async function cancel(c: Context) {
  const status = c.order.status as Status;
  const role = rolesOf(c.user).find((r) => canCancel(r, status, !!c.order.payment_confirmed_at));
  if (!role) return refuse("You cannot cancel this order at this stage.");
  c.user = { ...c.user, role };
  const reason = text(c.input, "note", "A reason", 2000);
  const left = status === "dispatched" || status === "picked_up";
  const action = left ? "cancelled_after_dispatch_exception" : "cancelled";
  const paid = await paidSoFar(c.q, c.order.id);
  // Whatever the customer has paid becomes money owed back to them.
  await postUnposted(c);
  if (c.order.released_at) {
    const entries = await c.q(
      `select id from ops.journal_entries
       where source_id = $1 and source_type in ('invoice','advance') and reverses is null`,
      [c.order.id],
    );
    await reverse(c.q, c.user, entries.map((e) => e.id), `${c.order.number} cancelled`);
    const [row] = await c.q(
      `select coalesce(sum(amount_kobo), 0) as total from ops.payments
       where order_id = $1 and voided_at is null and created_at > $2`,
      [c.order.id, c.order.released_at],
    );
    const later = Number(row.total);
    await post(c.q, c.user, {
      date: await entryDate(c.q),
      memo: `${c.order.number} cancelled: later payments owed back`,
      source_type: "cancellation",
      source_id: c.order.id,
      lines: [{ account: "1100", debit: later }, { account: "2100", credit: later }],
    });
    await takeBack(c.q, c.user, c.order, `${c.order.number} cancelled: ${reason}`);
  }
  // Goods that have not left go back into stock. Goods already gone come back only when the warehouse receives them.
  if (!left) await giveBack(c.q, c.user, c.order, "order cancelled before the goods left");
  await c.q("update ops.orders set refund_request = null, refund_due = $2 where id = $1", [
    c.order.id,
    paid > 0,
  ]);
  await log(c.q, c.user, c.order, action, "cancelled", reason);
}

/** The role a step is recorded under, or a refusal. */
function actingRole(user: User, step: Step, action: string, doc?: Row): Role {
  if (has(user, step.role)) return step.role;
  if (covers(user, step.role)) return "director";
  if (user.signs && ["query", "reject", "approve", "sign"].includes(action)) {
    if (doc?.created_by === user.id) refuse("You prepared this document, so someone else must decide on it.");
    return user.role;
  }
  return refuse("Your role cannot do this.");
}

export async function act(
  database: Database,
  user: User,
  orderId: string,
  action: string,
  input: Input,
  from: From = { ip: "", agent: "" },
): Promise<void> {
  // Signing needs the password again, not just an open session.
  if (action === "sign") {
    if (!has(user, "director") && !user.signs) refuse("Only the director can sign.");
    const check = await checkPassword(database, user.email, input.password ?? "");
    if (!check.ok) {
      refuse(
        check.error.startsWith("Wrong")
          ? "Wrong password. The document was not signed."
          : check.error,
      );
    }
  }
  await database.tx(async (q) => {
    // Locking the order makes simultaneous actions happen one after the other.
    const [order] = await q("select * from ops.orders where id::text = $1 for update", [orderId]);
    if (!order || !canSee(user, order)) refuse("Order not found.");
    order.from_ip = from.ip;
    const c: Context = { q, user, order, input, from };
    if (action === "resubmit") return resubmit(c);
    if (action === "cancel") return cancel(c);
    if (action === "reattribute") return reattribute(c);
    if (action === "pay_with_commission") return payWithCommission(c);
    // A copy kept on the company WhatsApp, noted in the history. It changes nothing else.
    if (action === "whatsapp_sent") return log(q, user, order, "whatsapp_sent", order.status, "Copy sent to the company WhatsApp");

    const step = Object.hasOwn(STEPS, action) ? STEPS[action] : null;
    if (!step) return refuse("Unknown action.");
    const gate = GATES[order.status as Status];
    const doc = gate && (await latest(q, order.id, gate.kind));
    c.user = { ...user, role: actingRole(user, step, action, doc) };
    if (!step.from.includes(order.status)) {
      refuse("This order has moved on. Reload the page to see where it is now.");
    }
    if (order.refund_request && action !== "decline_refund") {
      refuse("This order is on hold until the director decides on the refund.");
    }
    await step.run(c);
  });
}

// ---------- who can see what ----------

const canSee = (user: User, order: Row) =>
  !!user.signs || rolesOf(user).some((role) => roleSees(role, user, order));

function roleSees(role: Role, user: User, order: Row): boolean {
  switch (role) {
    case "director":
    case "marketing_manager":
      return true;
    case "accountant":
      return !!order.items_approved_at;
    case "warehouse":
      return !!order.released_at;
    default:
      return order.submitted_by === user.id || order.attributed_to === user.id;
  }
}

const VISIBLE_DOCS: Record<Role, DocKind[]> = {
  director: ["item_list", "invoice", "waybill"],
  marketing_manager: ["item_list"],
  accountant: ["item_list", "invoice"],
  warehouse: ["waybill"],
  field_marketer: [],
  marketing_officer: [],
};

/** Full access to an order's money: payments, invoices and every note. */
const seesMoney = (user: User) => has(user, "director", "accountant") || !!user.signs;

// Everyone else gets a history without the details their role must not see.
function visibleEvents(user: User, events: Row[]): Row[] {
  if (seesMoney(user)) return events;
  const money = (e: Row) => /^(payment|refund)_/.test(e.action);
  if (has(user, "marketing_manager")) {
    return events.map((e) =>
      money(e) || e.doc_kind === "invoice" || e.doc_kind === "waybill"
        ? { ...e, note: "", doc_hash: null }
        : e,
    );
  }
  if (has(user, "warehouse")) {
    const start = events.findIndex((e) => e.action === "invoice_recorded");
    return start < 0 ? [] : events.slice(start).filter((e) => !money(e));
  }
  const shared = ["submitted", "returned", "resubmitted", "accepted", "cancelled"];
  return events
    .filter((e) => e.from_status !== e.to_status)
    .map((e) => ({ ...e, doc_hash: null, note: shared.includes(e.action) ? e.note : "" }));
}

/** Who an order is waiting on, and for what. */
export function nextFor(o: Row) {
  const next = waitingOn(o.status, o.doc_status, o.source, o.fulfilment, {
    requested: !!o.refund_request,
    due: o.refund_due,
  });
  return next && o.source === "website" && o.status === "submitted" ? { ...next, task: "Call the customer to confirm" } : next;
}

/** Whether that is this person. */
export function isMine(user: User, o: Row) {
  const next = nextFor(o);
  if (!next) return false;
  if (o.status === "returned") return o.submitted_by === user.id;
  if (has(user, next.role)) return true;
  const gate = GATES[o.status as Status] && o.doc_status === "in_review" && !o.refund_request;
  return !!user.signs && !!gate && o.doc_author !== user.id;
}

export type Filter = { q?: string; status?: string; source?: string; from?: string; to?: string };

export async function listOrders(database: Database, user: User, filter: Filter = {}): Promise<Row[]> {
  const params: unknown[] = [];
  const param = (value: unknown) => `$${params.push(value)}`;
  const own = () => {
    const me = param(user.id);
    return `(o.submitted_by = ${me} or o.attributed_to = ${me})`;
  };
  const scope: Record<Role, () => string> = {
    director: () => "true",
    marketing_manager: () => "true",
    accountant: () => "o.items_approved_at is not null",
    warehouse: () => "o.released_at is not null",
    field_marketer: own,
    marketing_officer: own,
  };
  // Orders from an import that was undone stay on record, out of the way.
  const where = ["not (o.status = 'cancelled' and o.import_id is not null)", user.signs ? "true" : `(${rolesOf(user).map((role) => scope[role]()).join(" or ")})`];
  if (filter.q?.trim()) {
    const like = param(`%${filter.q.trim().replace(/[\\%_]/g, "\\$&")}%`);
    where.push(`(o.number ilike ${like} or o.customer_name ilike ${like} or o.customer_phone ilike ${like})`);
  }
  if (filter.status) where.push(`o.status = ${param(filter.status)}`);
  if (filter.source) where.push(`o.source = ${param(filter.source)}`);
  const placed = "(o.created_at at time zone 'Africa/Lagos')::date";
  if (isDate(filter.from)) where.push(`${placed} >= ${param(filter.from)}::date`);
  if (isDate(filter.to)) where.push(`${placed} <= ${param(filter.to)}::date`);
  const orders = await database.query(
    `select o.id, o.number, o.source, o.customer_name, o.fulfilment, o.status, o.waiting_since,
            o.submitted_by, o.created_at, u.name as submitted_by_name, o.attributed_to, w.name as attributed_to_name, w.role as attributed_role, o.refund_due, o.refund_request,
            o.requested_items, d.status as doc_status, d.kind as doc_kind, d.version as doc_version,
            d.created_by as doc_author, a.name as doc_author_name, l.content as list_content
     from ops.orders o join ops.users u on u.id = o.submitted_by
     left join ops.users w on w.id = o.attributed_to
     left join lateral (select * from ops.documents d
        where d.order_id = o.id and d.kind = case o.status
          when 'item_list_review' then 'item_list'
          when 'invoice_review' then 'invoice'
          when 'waybill_review' then 'waybill' end
        order by d.version desc limit 1) d on true
     left join ops.users a on a.id = d.created_by
     left join lateral (select content from ops.documents l
        where l.order_id = o.id and l.kind = 'item_list' order by l.version desc limit 1) l on true
     where ${where.join(" and ")}
     order by o.status in ('completed','cancelled') and not o.refund_due,
              case when o.status not in ('completed','cancelled') or o.refund_due then o.waiting_since end,
              o.waiting_since desc
     limit 500`,
    params,
  );
  // Prices and refund reasons stop here for anyone whose role must not see them.
  return orders.map(({ list_content, requested_items, refund_request, ...order }) => {
    const list = list_content && JSON.parse(list_content);
    return {
      ...order,
      refund_request: refund_request ? "asked" : null,
      item_count: (list ? list.items : JSON.parse(requested_items)).length,
      total: seesPrices(user) && list ? (list.total as number) : null,
    };
  });
}

export async function getOrder(database: Database, user: User, id: string) {
  const [order] = await database.query(
    `select o.*, u.name as submitted_by_name, w.name as attributed_to_name, w.role as attributed_role, o.sold_on::text as sale_day from ops.orders o
     join ops.users u on u.id = o.submitted_by left join ops.users w on w.id = o.attributed_to where o.id::text = $1`,
    [id],
  );
  if (!order || !canSee(user, order)) return null;
  const allDocs = await database.query(
    `select d.*, s.signer_name, s.signer_role, s.signed_at, s.auth_method, u.name as created_by_name,
            exists (select 1 from ops.documents n where n.order_id = d.order_id
              and n.kind = d.kind and n.version > d.version) as replaced
     from ops.documents d join ops.users u on u.id = d.created_by
     left join ops.signatures s on s.document_id = d.id
     where d.order_id = $1 order by d.created_at, d.version`,
    [order.id],
  );
  const events = await database.query("select * from ops.events where order_id = $1 order by id", [
    order.id,
  ]);
  const money = seesMoney(user);
  const payments = money
    ? await database.query(
        `select p.id, p.amount_kobo, p.method, p.reference, p.paid_on::text as paid_on, p.voided_at, p.proof is not null as has_proof,
                (o.payment_confirmed_at is null
                  or p.created_at > coalesce(o.released_at, o.payment_confirmed_at)) as can_void
         from ops.payments p join ops.orders o on o.id = p.order_id
         where p.order_id = $1 order by p.created_at`,
        [order.id],
      )
    : [];
  const gate = GATES[order.status as Status];
  const current = gate && allDocs.filter((d) => d.kind === gate.kind).at(-1);

  // Once approved, show what was approved rather than what was first asked for.
  const approved = allDocs.findLast((d) => d.kind === "item_list" && d.status === "approved");
  const items: RequestedItem[] = approved
    ? (JSON.parse(approved.content).items as PricedItem[]).map(
        ({ product, quantity, unit }) => ({ product, quantity, unit }),
      )
    : (JSON.parse(order.requested_items) as RequestedItem[]).map(({ price, ...item }) =>
        price && seesPrices(user) ? { ...item, price } : item,
      );
  const { requested_items: _, ...shown } = order;
  const kinds = user.signs ? VISIBLE_DOCS.director : rolesOf(user).flatMap((role) => VISIBLE_DOCS[role]);
  return {
    order: {
      ...shown,
      refund_request: money ? order.refund_request : order.refund_request && "asked",
      doc_status: current?.status ?? null,
      doc_author: current?.created_by ?? null,
    } as Row,
    docs: allDocs.filter((d) => kinds.includes(d.kind)),
    events: visibleEvents(user, events),
    payments,
    refunded: money ? await refunded(database.query, order.id) : 0,
    items,
    docStatus: (current?.status ?? null) as DocStatus | null,
  };
}
