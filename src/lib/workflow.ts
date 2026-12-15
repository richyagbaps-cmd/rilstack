import { createHash } from "node:crypto";
import type { Database, Query, Row } from "./db.ts";
import { checkPassword } from "./passwords.ts";
import {
  DOCS,
  GATES,
  canCancel,
  lineTotal,
  naira,
  parseNaira,
  parseQuantity,
  today,
  type DocKind,
  type DocStatus,
  type PricedItem,
  type RequestedItem,
  type Role,
  type Status,
  type User,
} from "./rules.ts";

/** A refusal the person can read and act on. Anything else is a bug. */
export class Refused extends Error {}
function refuse(message: string): never {
  throw new Refused(message);
}

export type Input = Record<string, string>;

// ---------- reading input ----------

function text(input: Input, key: string, label: string, max = 300) {
  const value = (input[key] ?? "").trim();
  if (!value) refuse(`${label} is required.`);
  if (value.length > max) refuse(`${label} is too long.`);
  return value;
}
const optional = (input: Input, key: string, max = 1000) =>
  (input[key] ?? "").trim().slice(0, max);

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

function pricedItems(input: Input): { items: PricedItem[]; total: number } {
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
  const total = items.reduce((sum, item) => sum + item.line_total, 0);
  if (!Number.isSafeInteger(total)) refuse("The order total is too large.");
  return { items, total };
}

function details(input: Input) {
  const fulfilment = input.fulfilment === "pickup" ? "pickup" : "delivery";
  return {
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
function canonical(value: unknown): string {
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

async function nextNumber(q: Query, prefix: string) {
  const [row] = await q(
    `insert into ops.counters as c (name, value) values ($1, 1)
     on conflict (name) do update set value = c.value + 1 returning value`,
    [prefix],
  );
  return `${prefix}-${String(row.value).padStart(5, "0")}`;
}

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
       note, document_id, doc_kind, doc_version, doc_hash)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      order.id, action, user.id, user.name, user.role, order.status, to, note,
      doc?.id ?? null, doc?.kind ?? null, doc?.version ?? null, doc?.hash ?? null,
    ],
  );
  await q("update ops.orders set status = $2, waiting_since = now() where id = $1", [
    order.id,
    to,
  ]);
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
) {
  const previous = await latest(q, orderId, kind);
  if (previous?.status === "signed" || previous?.status === "approved") {
    refuse(`The ${DOCS[kind].toLowerCase()} is already final.`);
  }
  // A rejected version stays marked as rejected; a queried one is replaced.
  if (previous && previous.status !== "rejected") {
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
  const content = JSON.parse(list.content) as { items: PricedItem[]; total: number };
  return { ...content, source: `${list.number} v${list.version}` };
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
    total: approved.total,
  };
}

async function waybillContent(q: Query, order: Row, input: Input) {
  const { items } = await approvedItems(q, order.id);
  const pickup = order.fulfilment === "pickup";
  return {
    order: order.number,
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

async function contentFor(kind: DocKind, c: Context): Promise<object> {
  if (kind === "item_list") return pricedItems(c.input);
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
  if (user.role !== "field_marketer" && user.role !== "marketing_officer") {
    refuse("Only field marketers and marketing officers can submit orders.");
  }
  const d = details(input);
  const items = requestedItems(input);
  const source = user.role === "field_marketer" ? "field_marketer" : "officer";
  return database.tx(async (q) => {
    const [order] = await q(
      `insert into ops.orders (number, source, submitted_by, customer_name, customer_phone,
         fulfilment, address, notes, requested_items, status)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'submitted') returning id`,
      [
        await nextNumber(q, "ORD"), source, user.id, d.customer_name, d.customer_phone,
        d.fulfilment, d.address, d.notes, JSON.stringify(items),
      ],
    );
    await log(q, user, { id: order.id, status: null }, "submitted", "submitted");
    return order.id as string;
  });
}

// ---------- everything that happens to an order afterwards ----------

type Context = { q: Query; user: User; order: Row; input: Input };
type Step = { role: Role; from: Status[]; run: (c: Context) => Promise<void> };

/** Saves corrected customer details and describes what changed, for the history. */
async function updateDetails({ q, order, input }: Context) {
  const next: Input = details(input);
  const changed = Object.keys(next).filter((key) => next[key] !== order[key]);
  if (changed.length) {
    await q(
      `update ops.orders set customer_name = $2, customer_phone = $3, fulfilment = $4,
         address = $5, notes = $6 where id = $1`,
      [order.id, next.customer_name, next.customer_phone, next.fulfilment, next.address, next.notes],
    );
  }
  return changed
    .map((key) => `${key.replace("_", " ")} changed from "${order[key]}" to "${next[key]}"`)
    .join("; ");
}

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

const STEPS: Record<string, Step> = {
  accept: {
    role: "marketing_manager",
    from: ["submitted"],
    run: async (c) =>
      log(c.q, c.user, c.order, "accepted", "accepted", await updateDetails(c)),
  },
  return: {
    role: "marketing_manager",
    from: ["submitted"],
    run: (c) =>
      log(c.q, c.user, c.order, "returned", "returned", text(c.input, "note", "A reason", 2000)),
  },
  submit_items: submitDocument("marketing_manager", "accepted", "item_list", "item_list_review"),
  revise_items: reviseDocument("marketing_manager", "item_list_review"),

  query: sendBack("queried", "A question"),
  reject: sendBack("rejected", "A reason"),
  approve: {
    role: "director",
    from: ["item_list_review"],
    run: async (c) => {
      const doc = await reviewed(c);
      await c.q("update ops.documents set status = 'approved' where id = $1", [doc.id]);
      await c.q("update ops.orders set items_approved_at = now() where id = $1", [c.order.id]);
      await log(c.q, c.user, c.order, "item_list_approved", "items_approved", "", doc);
    },
  },
  sign: {
    role: "director",
    from: ["invoice_review", "waybill_review"],
    run: async (c) => {
      const doc = await reviewed(c);
      await c.q("update ops.documents set status = 'signed' where id = $1", [doc.id]);
      await c.q(
        `insert into ops.signatures (document_id, version, hash, signer_id, signer_name)
         values ($1,$2,$3,$4,$5)`,
        [doc.id, doc.version, doc.hash, c.user.id, c.user.name],
      );
      const to: Status = doc.kind === "invoice" ? "invoice_signed" : "waybill_signed";
      await log(c.q, c.user, c.order, to, to, "", doc);
    },
  },

  record_payment: {
    role: "accountant",
    from: ["items_approved"],
    run: async (c) => {
      const amount = parseNaira(c.input.amount ?? "") || refuse("Enter a valid amount.");
      const method = c.input.method ?? "";
      if (!["cash", "transfer", "pos"].includes(method)) refuse("Choose a payment method.");
      const reference =
        method === "cash"
          ? optional(c.input, "reference", 100)
          : text(c.input, "reference", "A reference number", 100);
      const paidOn = c.input.paid_on ?? "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || Number.isNaN(Date.parse(paidOn))) {
        refuse("Enter the payment date.");
      }
      if (paidOn > today()) refuse("The payment date cannot be in the future.");
      if (reference) {
        const used = await c.q(
          `select 1 from ops.payments
           where method = $1 and lower(reference) = lower($2) and voided_at is null`,
          [method, reference],
        );
        if (used.length) refuse("That reference number has already been recorded.");
      }
      await c.q(
        `insert into ops.payments (order_id, amount_kobo, method, reference, paid_on, recorded_by)
         values ($1,$2,$3,$4,$5,$6)`,
        [c.order.id, amount, method, reference, paidOn, c.user.id],
      );
      const ref = reference ? `, ref ${reference}` : "";
      await log(c.q, c.user, c.order, "payment_recorded", "items_approved",
        `${naira(amount)} by ${method}${ref}, paid ${paidOn}`);
    },
  },
  void_payment: {
    role: "accountant",
    from: ["items_approved"],
    run: async (c) => {
      const note = text(c.input, "note", "A reason", 2000);
      const [payment] = await c.q(
        `update ops.payments set voided_at = now()
         where id::text = $1 and order_id = $2 and voided_at is null returning *`,
        [c.input.payment_id ?? "", c.order.id],
      );
      if (!payment) refuse("That payment was not found.");
      await log(c.q, c.user, c.order, "payment_voided", "items_approved",
        `${naira(Number(payment.amount_kobo))} by ${payment.method}: ${note}`);
    },
  },
  confirm_payment: {
    role: "accountant",
    from: ["items_approved"],
    run: async (c) => {
      const { total } = await approvedItems(c.q, c.order.id);
      const paid = await paidSoFar(c.q, c.order.id);
      if (paid !== total) {
        refuse(`Payments recorded (${naira(paid)}) do not match the approved total (${naira(total)}).`);
      }
      await c.q("update ops.orders set payment_confirmed_at = now() where id = $1", [c.order.id]);
      await log(c.q, c.user, c.order, "payment_confirmed", "payment_confirmed", naira(paid));
    },
  },
  submit_invoice: submitDocument("accountant", "payment_confirmed", "invoice", "invoice_review"),
  revise_invoice: reviseDocument("accountant", "invoice_review"),
  record_invoice: {
    role: "accountant",
    from: ["invoice_signed"],
    run: async (c) => {
      await c.q("update ops.orders set released_at = now() where id = $1", [c.order.id]);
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
    run: (c) => {
      const to: Status = c.order.fulfilment === "pickup" ? "picked_up" : "dispatched";
      return log(c.q, c.user, c.order, to, to, optional(c.input, "note"));
    },
  },
  complete: {
    role: "warehouse",
    from: ["dispatched", "picked_up"],
    run: (c) => log(c.q, c.user, c.order, "completed", "completed", optional(c.input, "note")),
  },
};

async function resubmit(c: Context) {
  if (c.order.status !== "returned" || c.order.submitted_by !== c.user.id) {
    refuse("This order cannot be resubmitted.");
  }
  const items = JSON.stringify(requestedItems(c.input));
  const changes = [await updateDetails(c)];
  if (items !== c.order.requested_items) {
    await c.q("update ops.orders set requested_items = $2 where id = $1", [c.order.id, items]);
    changes.push("items changed");
  }
  await log(c.q, c.user, c.order, "resubmitted", "submitted", changes.filter(Boolean).join("; "));
}

async function cancel(c: Context) {
  const status = c.order.status as Status;
  if (!canCancel(c.user.role, status, !!c.order.payment_confirmed_at)) {
    refuse("You cannot cancel this order at this stage.");
  }
  const reason = text(c.input, "note", "A reason", 2000);
  const left = status === "dispatched" || status === "picked_up";
  const action = left ? "cancelled_after_dispatch_exception" : "cancelled";
  await log(c.q, c.user, c.order, action, "cancelled", reason);
}

export async function act(
  database: Database,
  user: User,
  orderId: string,
  action: string,
  input: Input,
): Promise<void> {
  // Signing needs the password again, not just an open session.
  if (action === "sign") {
    if (user.role !== "director") refuse("Only the director can sign.");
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
    const c: Context = { q, user, order, input };
    if (action === "resubmit") return resubmit(c);
    if (action === "cancel") return cancel(c);

    const step = Object.hasOwn(STEPS, action) ? STEPS[action] : null;
    if (!step) return refuse("Unknown action.");
    if (user.role !== step.role) refuse("Your role cannot do this.");
    if (!step.from.includes(order.status)) {
      refuse("This order has moved on. Reload the page to see where it is now.");
    }
    await step.run(c);
  });
}

// ---------- who can see what ----------

function canSee(user: User, order: Row): boolean {
  switch (user.role) {
    case "director":
    case "marketing_manager":
      return true;
    case "accountant":
      return !!order.items_approved_at;
    case "warehouse":
      return !!order.released_at;
    default:
      return order.submitted_by === user.id;
  }
}

const VISIBLE_DOCS: Record<Role, DocKind[]> = {
  director: ["item_list", "invoice", "waybill"],
  marketing_manager: ["item_list", "invoice", "waybill"],
  accountant: ["item_list", "invoice"],
  warehouse: ["waybill"],
  field_marketer: [],
  marketing_officer: [],
};

// The warehouse and the people who submit orders get a history without financial detail.
function visibleEvents(user: User, events: Row[]): Row[] {
  if (user.role === "warehouse") {
    return events.slice(events.findIndex((e) => e.action === "invoice_recorded"));
  }
  if (user.role === "field_marketer" || user.role === "marketing_officer") {
    const shared = ["returned", "resubmitted", "accepted", "cancelled"];
    return events
      .filter((e) => e.from_status !== e.to_status)
      .map((e) => ({ ...e, doc_hash: null, note: shared.includes(e.action) ? e.note : "" }));
  }
  return events;
}

export async function listOrders(database: Database, user: User): Promise<Row[]> {
  const where = {
    director: "true",
    marketing_manager: "true",
    accountant: "o.items_approved_at is not null",
    warehouse: "o.released_at is not null",
    field_marketer: "o.submitted_by = $1",
    marketing_officer: "o.submitted_by = $1",
  }[user.role];
  return database.query(
    `select o.id, o.number, o.source, o.customer_name, o.fulfilment, o.status, o.waiting_since,
            o.submitted_by, u.name as submitted_by_name,
            (select d.status from ops.documents d
              where d.order_id = o.id and d.kind = case o.status
                when 'item_list_review' then 'item_list'
                when 'invoice_review' then 'invoice'
                when 'waybill_review' then 'waybill' end
              order by d.version desc limit 1) as doc_status
     from ops.orders o join ops.users u on u.id = o.submitted_by
     where ${where}
     order by o.status in ('completed','cancelled'),
              case when o.status not in ('completed','cancelled') then o.waiting_since end,
              o.waiting_since desc
     limit 500`,
    where.includes("$1") ? [user.id] : [],
  );
}

export async function getOrder(database: Database, user: User, id: string) {
  const [order] = await database.query(
    `select o.*, u.name as submitted_by_name from ops.orders o
     join ops.users u on u.id = o.submitted_by where o.id::text = $1`,
    [id],
  );
  if (!order || !canSee(user, order)) return null;
  const allDocs = await database.query(
    `select d.*, s.signer_name, s.signed_at, u.name as created_by_name
     from ops.documents d join ops.users u on u.id = d.created_by
     left join ops.signatures s on s.document_id = d.id
     where d.order_id = $1 order by d.created_at, d.version`,
    [order.id],
  );
  const events = await database.query(
    "select * from ops.events where order_id = $1 order by id",
    [order.id],
  );
  const payments = ["director", "marketing_manager", "accountant"].includes(user.role)
    ? await database.query(
        `select id, amount_kobo, method, reference, paid_on::text as paid_on, voided_at
         from ops.payments where order_id = $1 order by created_at`,
        [order.id],
      )
    : [];
  const gate = GATES[order.status as Status];
  const current = gate && allDocs.filter((d) => d.kind === gate.kind).at(-1);

  // Once approved, show what was approved rather than what was first asked for.
  const approved = allDocs.find((d) => d.kind === "item_list" && d.status === "approved");
  const items: RequestedItem[] = approved
    ? (JSON.parse(approved.content).items as PricedItem[]).map(
        ({ product, quantity, unit }) => ({ product, quantity, unit }),
      )
    : JSON.parse(order.requested_items);
  return {
    order,
    docs: allDocs.filter((d) => VISIBLE_DOCS[user.role].includes(d.kind)),
    events: visibleEvents(user, events),
    payments,
    items,
    docStatus: (current?.status ?? null) as DocStatus | null,
  };
}
