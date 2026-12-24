import { AVAILABILITY, listProducts, type Availability } from "./catalog.ts";
import { commissionEntries } from "./commission.ts";
import { owed, stockList } from "./stock.ts";
import type { Database, Row } from "./db.ts";
import { REPORTS, canSeeFinance, chart, journal, overview, whoList, type Report } from "./finance.ts";
import { isDate } from "./input.ts";
import type { Block } from "./pdf.ts";
import { sheetOf } from "./sheets.ts";
import { PRESETS, asReport, behind, describe, facts, pivot, presetPivot, reach, readPivot } from "./pivot.ts";
import { DOCS, DOC_STATUSES, ROLES, STATUSES, has, naira, today, when, type DocKind, type DocStatus, type PricedItem, type Role, type Status, type User } from "./rules.ts";
import { getOrder, listOrders } from "./workflow.ts";

// Everything that can be downloaded as a PDF. Each one gives a person exactly what its screen would.

export type Paper = { file: string; title: string; about?: string[]; blocks: Block[]; bare?: boolean };
type Search = Record<string, string | undefined>;
type Make = (database: Database, user: User, search: Search) => Promise<Paper | null>;

const table = (report: Pick<Report, "columns" | "rows" | "totals">, heading?: string): Block => ({ kind: "table", heading, report });
const kobo = (value: unknown) => Number(value ?? 0);

/** One version of an item list, invoice or waybill. */
export function documentBlocks(doc: Row): Block[] {
  const c = JSON.parse(doc.content);
  const items = c.items as PricedItem[];
  const priced = doc.kind !== "waybill";
  const rows = (
    doc.kind === "invoice"
      ? [["Order", c.order], ["From item list", c.item_list], ["Bill to", c.bill_to], ["Address", c.bill_address], ["Notes", c.notes]]
      : doc.kind === "waybill"
        ? [["Order", c.order], ["Method", c.method === "pickup" ? "Customer pickup" : "Delivery"], ["Customer", `${c.customer_name}, ${c.customer_phone}`], ["Address", c.address],
           [c.method === "pickup" ? "Collected by" : "Driver", `${c.person}, ${c.person_phone}`], ["Vehicle", c.vehicle], ["Notes", c.notes]]
        : []
  ).filter(([, value]) => value) as [string, string][];
  const final = (doc.status === "signed" || doc.status === "approved") && !doc.replaced;
  return [
    ...(final ? [] : [{ kind: "text", warn: true, text: doc.replaced ? "REPLACED BY A NEWER VERSION. NOT VALID." : "NOT SIGNED. NOT VALID." } as Block]),
    { kind: "facts", rows: [...rows, ["Date", when(doc.created_at)]] },
    table({
      columns: ["Product", "Quantity", ...(priced ? ["Unit price", "Total"] : [])],
      rows: [
        ...items.map((i) => [i.product, `${i.quantity} ${i.unit}`, ...(priced ? [i.unit_price, i.line_total] : [])]),
        ...(priced && c.discount ? [[`${c.discount.label} (goods ${naira(c.subtotal)})`, "", "", -c.discount.amount]] : []),
        ...(priced && c.delivery ? [[c.delivery.label, "", "", c.delivery.amount]] : []),
      ],
      ...(priced && { totals: ["Total", "", "", c.total as number] }),
    }),
    ...(c.tax > 0 ? [{ kind: "text", text: `The total includes VAT at ${c.vat_percent}%: ${naira(c.tax)}.` } as Block] : []),
    ...(doc.signed_at ? [{ kind: "seal", lines: [signature(doc), `Signed ${when(doc.signed_at)}, version ${doc.version}`] } as Block] : []),
    { kind: "text", text: `Version ${doc.version}. Document hash: ${doc.hash}` },
  ];
}
/** A document from before this app never carries the director's name as if the director had signed it. */
const signature = (doc: Row) =>
  doc.auth_method === "migration" ? "Auto-signed (migration): brought in from old records" : `Signed by ${doc.signer_name}${doc.signer_role === "stand-in" ? " on behalf of the director" : ""}, with a password`;

/** The number of the order's current invoice, for its waybill. */
export const invoiceFor = (docs: Row[]) =>
  docs.filter((d) => d.kind === "invoice" && d.status !== "rejected" && d.status !== "superseded").sort((a, b) => b.version - a.version)[0]?.number as string | undefined;

const docTitle = (doc: Row) => `${DOCS[doc.kind as DocKind]} ${doc.number}`;
const words = (value: string) => value[0].toUpperCase() + value.slice(1).replaceAll("_", " ");

const FULL_REPORT = [
  "profit-loss", "balance-sheet", "cash-flow", "cash-position", "trial-balance", "receivables", "payables",
  "sales-customer", "sales-product", "commission-owed", "commission-paid", "vat", "cheques",
];

export const PAPERS: Record<string, Make> = {
  doc: async (database, user, { order, id }) => {
    const docs = (await getOrder(database, user, order ?? ""))?.docs ?? [];
    const doc = docs.find((d) => d.id === id);
    if (!doc) return null;
    const paper = { file: `${doc.number}-v${doc.version}`, title: docTitle(doc), about: [DOC_STATUSES[doc.status as DocStatus]] };
    if (doc.kind === "item_list") return { ...paper, blocks: documentBlocks(doc) };
    return { ...paper, bare: true, blocks: [{ kind: "sheet", sheet: sheetOf(doc, invoiceFor(docs)) }] };
  },

  order: async (database, user, { id }) => {
    const found = await getOrder(database, user, id ?? "");
    if (!found) return null;
    const { order, items, payments, events, docs } = found;
    return {
      file: order.number, title: `Order ${order.number}`, about: [STATUSES[order.status as Status]],
      blocks: [
        {
          kind: "facts",
          rows: [
            ["Customer", `${order.customer_name}, ${order.customer_phone}`], [order.fulfilment === "pickup" ? "Pickup" : "Delivery", order.address || "Customer collects"],
            ["Sale brought by", order.attributed_to_name ?? "Nobody yet"], ["Placed", when(order.created_at)], ...(order.notes ? [["Notes", order.notes] as [string, string]] : []),
          ],
        },
        table({ columns: ["Product", "Quantity"], rows: items.map((i) => [i.product, `${i.quantity} ${i.unit}`]) }, "Items"),
        ...(docs.length ? [table({ columns: ["Document", "Version", "Status"], rows: docs.map((d) => [docTitle(d), String(d.version), DOC_STATUSES[d.status as DocStatus]]) }, "Documents")] : []),
        ...(payments.length ? [table({ columns: ["Payment", "Reference", "Paid on", "Amount"], rows: payments.map((p) => [words(p.method) + (p.voided_at ? " (voided)" : ""), p.reference, p.paid_on, kobo(p.amount_kobo)]) }, "Payments")] : []),
        table({ columns: ["When", "What", "By", "Note"], rows: events.map((e) => [when(e.created_at), words(e.action), e.actor_name, e.note]) }, "History"),
      ],
    };
  },

  /** Every invoice signed in a period, each on its own page, for filing. */
  invoices: async ({ query }, user, { from, to }) => {
    if (!has(user, "director", "accountant") || !isDate(from) || !isDate(to)) return null;
    const docs = await query(
      `select d.*, s.signer_name, s.signer_role, s.signed_at, s.auth_method,
              exists (select 1 from ops.documents n where n.order_id = d.order_id and n.kind = d.kind and n.version > d.version) as replaced
       from ops.documents d join ops.signatures s on s.document_id = d.id join ops.orders o on o.id = d.order_id
       where d.kind = 'invoice' and o.status <> 'cancelled' and (s.signed_at at time zone 'Africa/Lagos')::date between $1::date and $2::date order by s.signed_at, d.number limit 400`,
      [from, to],
    );
    return {
      file: `invoices-${from}-${to}`, title: `Invoices signed ${from} to ${to}`, about: [docs.length === 1 ? "1 invoice" : `${docs.length} invoices`, ...(docs.length === 400 ? ["Only the first 400 are here. Choose a shorter period for the rest."] : [])],
      blocks: [
        table({ columns: ["Invoice", "Bill to", "Signed", "Total"], rows: docs.map((d) => [d.number, JSON.parse(d.content).bill_to, when(d.signed_at), JSON.parse(d.content).total]), totals: ["Total", "", "", docs.reduce((t, d) => t + JSON.parse(d.content).total, 0)] }),
        ...docs.map((d): Block => ({ kind: "sheet", sheet: sheetOf(d) })),
      ],
    };
  },

  /** Every waybill signed on a day, each on its own page, for the day's dispatches. */
  waybills: async ({ query }, user, { from, to }) => {
    if (!has(user, "director", "warehouse") || !isDate(from) || !isDate(to)) return null;
    const docs = await query(
      `select d.*, s.signer_name, s.signer_role, s.signed_at, s.auth_method,
              exists (select 1 from ops.documents n where n.order_id = d.order_id and n.kind = d.kind and n.version > d.version) as replaced
       from ops.documents d join ops.signatures s on s.document_id = d.id join ops.orders o on o.id = d.order_id
       where d.kind = 'waybill' and o.status <> 'cancelled' and (s.signed_at at time zone 'Africa/Lagos')::date between $1::date and $2::date
         and not exists (select 1 from ops.documents n where n.order_id = d.order_id and n.kind = 'waybill' and n.version > d.version)
       order by s.signed_at, d.number limit 200`,
      [from, to],
    );
    return {
      file: `waybills-${from}-${to}`, title: from === to ? `Waybills signed ${from}` : `Waybills signed ${from} to ${to}`, about: [docs.length === 1 ? "1 waybill" : `${docs.length} waybills`],
      bare: true,
      blocks: docs.map((d): Block => ({ kind: "sheet", sheet: sheetOf(d) })),
    };
  },

  receipt: async ({ query }, user, { id }) => {
    if (!canSeeFinance(user)) return null;
    const [p] = await query(
      `select p.*, p.paid_on::text as paid, o.number as order_number, o.customer_name, a.name as account_name, u.name as clerk, e.number as entry
       from ops.payments p join ops.orders o on o.id = p.order_id left join ops.accounts a on a.code = p.account join ops.users u on u.id = p.recorded_by
       left join ops.journal_entries e on e.id = p.entry_id where p.id::text = $1`,
      [id],
    );
    if (!p) return null;
    return {
      file: `receipt-${p.order_number}`, title: `Receipt for ${p.order_number}`,
      blocks: [
        ...(p.voided_at ? [{ kind: "text", warn: true, text: "THIS PAYMENT WAS VOIDED. NOT VALID." } as Block] : []),
        {
          kind: "facts",
          rows: ([["Received from", p.customer_name], ["Amount", naira(kobo(p.amount_kobo))], ["Paid on", p.paid], ["By", words(p.method)], ["Reference", p.reference], ["Paid into", p.account_name], ["Recorded by", p.clerk], ["Entry in the books", p.entry]] as [string, string][]).filter(([, v]) => v),
        },
      ],
    };
  },

  bill: async ({ query }, user, { id }) => {
    if (!canSeeFinance(user)) return null;
    const [b] = await query(
      `select b.*, b.billed_on::text as billed, b.due_on::text as due, b.paid_on::text as paid, a.name as category_name, f.name as account_name, u.name as clerk
       from ops.bills b join ops.accounts a on a.code = b.category left join ops.accounts f on f.code = b.paid_from join ops.users u on u.id = b.created_by where b.id::text = $1`,
      [id],
    );
    if (!b) return null;
    const entries = await journal(query, { source: b.id });
    return {
      file: b.number, title: `Bill ${b.number}`,
      blocks: [
        ...(b.voided_at ? [{ kind: "text", warn: true, text: "THIS BILL WAS VOIDED." } as Block] : []),
        {
          kind: "facts",
          rows: ([
            ["Paid to", b.supplier], ["Amount", naira(kobo(b.amount_kobo))], ["For", b.category_name], ["Details", b.description], ["Dated", b.billed], ["Due", b.due],
            ["Paid", b.paid ?? "Not paid yet"], ["By", b.method && words(b.method)], [b.method === "cheque" ? "Cheque number" : "Reference", b.reference], ["Paid from", b.account_name], ["Recorded by", b.clerk],
          ] as [string, string][]).filter(([, v]) => v),
        },
        table({ columns: ["Date", "Entry", "What"], rows: entries.map((e) => [e.date, e.number, e.memo]).reverse() }, "In the books"),
      ],
    };
  },

  report: async ({ query }, user, { name = "", from, to, who }) => {
    if (!canSeeFinance(user) || !Object.hasOwn(REPORTS, name)) return null;
    const { title, ...report } = await REPORTS[name].run(query, { from: isDate(from) ? from! : `${today().slice(0, 4)}-01-01`, to: isDate(to) ? to! : today(), who });
    return { file: `${name}-${to ?? today()}`, title, blocks: [table(report)] };
  },

  "my-commission": async ({ query }, user) => {
    const rows = await commissionEntries(query, user.id);
    return {
      file: "my-commission", title: `Commission of ${user.name}`,
      blocks: [table({
        columns: ["Date", "Order", "Invoice", "Status", "Sale", "Commission"], rows: rows.map((r) => [r.day, r.order_number, r.invoice, r.payout ? `${r.state} on ${r.paid_on}` : r.state, r.base, r.amount]),
        totals: ["Total", "", "", "", rows.reduce((t, r) => t + r.base, 0), rows.reduce((t, r) => t + r.amount, 0)],
      })],
    };
  },

  /** A ready-made report, such as preset=sales.2, or one that was built. */
  pivot: async ({ query }, user, search) => {
    const [group, n] = (search.preset ?? "").split(".");
    const preset = Object.hasOwn(PRESETS, group) ? PRESETS[group][Number(n)] : undefined;
    const p = preset ? presetPivot(preset, readPivot(search, { kind: preset.pivot.kind })) : readPivot(search);
    if (!reach(user, p.kind)) return null;
    const { kept } = await facts(query, user, p);
    const t = pivot(p, preset?.only ? kept.filter(preset.only) : kept);
    const title = preset?.name ?? (search.name || "Report");
    return { file: title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), title, about: [describe(p), `Shown by ${t.columns.slice(0, t.labels).join(", then ").toLowerCase()}${p.cols ? ", across by " + p.cols : ""}`], blocks: [table(asReport(title, t))] };
  },

  behind: async ({ query }, user, search) => {
    const p = readPivot(search);
    if (!reach(user, p.kind)) return null;
    const rows = behind((await facts(query, user, p)).kept);
    return {
      file: "details", title: "What is behind the number", about: [describe(p)],
      blocks: [table({ columns: ["Date", "What", "Who", "Amount"], rows: rows.map((r) => [r.day, r.title, r.who, r.amount]), totals: ["Total", "", "", rows.reduce((t, r) => t + r.amount, 0)] })],
    };
  },

  orders: async (database, user, search) => {
    const rows = await listOrders(database, user, { q: search.q, status: search.status, source: search.source, from: search.from, to: search.to });
    const priced = rows.some((o) => o.total !== null);
    return {
      file: "orders", title: "Orders", about: [`${rows.length} orders${rows.length === 500 ? ", the first 500" : ""}`],
      blocks: [table({
        columns: ["Order", "Customer", "Sale brought by", "Placed", "Status", ...(priced ? ["Total"] : [])],
        rows: rows.map((o) => [o.number, o.customer_name, o.attributed_to_name ?? "", when(o.created_at), STATUSES[o.status as Status], ...(priced ? [o.total ?? ""] : [])]),
      })],
    };
  },

  products: async ({ query }, user) => {
    const rows = (await listProducts(query, user)).filter((p) => p.active);
    return {
      file: "price-list", title: "Products and prices", about: [`On ${today()}`],
      blocks: [table({ columns: ["Product", "Unit", "Availability", "Price"], rows: rows.map((p) => [p.name, p.unit, AVAILABILITY[p.availability as Availability], p.price_kobo ? kobo(p.price_kobo) : "Ask"]) })],
    };
  },

  journal: async ({ query }, user, { account, source }) => {
    if (!canSeeFinance(user)) return null;
    const entries = await journal(query, { account, source, limit: 2000 });
    return {
      file: "journal", title: account ? `Journal, account ${account}` : "Journal", about: entries.length === 2000 ? ["The latest 2,000 entries"] : [],
      blocks: [table({
        columns: ["Date", "Entry", "What", "Account", "Debit", "Credit"],
        rows: entries.flatMap((e) => (e.lines as Row[]).map((l, i) => [i ? "" : e.date, i ? "" : e.number, i ? "" : e.memo, `${l.account} ${l.name}`, kobo(l.debit) || "", kobo(l.credit) || ""])),
      })],
    };
  },

  bills: async ({ query }, user) => {
    if (!canSeeFinance(user)) return null;
    const rows = await query(
      `select b.*, b.billed_on::text as billed, b.due_on::text as due, b.paid_on::text as paid, a.name as what from ops.bills b join ops.accounts a on a.code = b.category
       where b.voided_at is null order by b.billed_on desc, b.number desc limit 2000`,
    );
    return {
      file: "bills", title: "Bills and expenses",
      blocks: [table({
        columns: ["Date", "Bill", "Paid to", "For", "Status", "How", "Amount"],
        rows: rows.map((b) => [b.billed, b.number, b.supplier, b.what, b.paid ? `Paid ${b.paid}` : b.due ? `Due ${b.due}` : "Not paid", [b.method && words(b.method), b.reference].filter(Boolean).join(" "), kobo(b.amount_kobo)]),
        totals: ["Total", "", "", "", "", "", rows.reduce((t, b) => t + kobo(b.amount_kobo), 0)],
      })],
    };
  },

  /** Every money report in one document, for a period: what the director hands to an accountant or a bank. */
  "full-report": async ({ query }, user, { from, to }) => {
    if (!canSeeFinance(user)) return null;
    const range = { from: isDate(from) ? from! : `${today().slice(0, 4)}-01-01`, to: isDate(to) ? to! : today() };
    const { cards, alerts } = await overview(query);
    const blocks: Block[] = [
      table({ columns: ["", "Amount"], rows: cards.map(([label, value]) => [label, value]) }, `Summary on ${today()}`),
      ...alerts.map((text): Block => ({ kind: "text", text })),
    ];
    for (const name of FULL_REPORT) {
      if (!Object.hasOwn(REPORTS, name)) continue;
      const { title, ...report } = await REPORTS[name].run(query, range);
      blocks.push(report.rows.length ? table(report, title) : { kind: "text", strong: true, text: `${title}: nothing in this period.` });
    }
    const stock = await stockList(query);
    const held = await owed(query);
    blocks.push(table({
      columns: ["Product", "In the store", "Sold not supplied", "Free to sell"],
      rows: stock.map((p) => {
        const out = held.get(p.name.toLowerCase()) ?? 0;
        return p.counted ? [p.name, `${Number(p.stock)} ${p.unit}`, `${out}`, `${Number(p.stock) - out}`] : [p.name, "Not counted yet", `${out}`, ""];
      }),
    }, "Stock balance"));
    return { file: `financial-report-${range.from}-to-${range.to}`, title: "Financial report", about: [`${range.from} to ${range.to}`], blocks };
  },

  finance: async ({ query }, user) => {
    if (!canSeeFinance(user)) return null;
    const { cards, alerts } = await overview(query);
    return {
      file: "finance", title: "Finance overview", about: [`On ${today()}`],
      blocks: [table({ columns: ["", "Amount"], rows: cards.map(([label, value]) => [label, value]) }), ...alerts.map((text): Block => ({ kind: "text", text }))],
    };
  },

  accounts: async ({ query }, user) => {
    if (!canSeeFinance(user)) return null;
    return { file: "accounts", title: "Accounts", about: [`On ${today()}`], blocks: [table({ columns: ["Code", "Account", "Type", "Balance"], rows: (await chart(query)).map((a) => [a.code, a.name, words(a.type), a.balance]) })] };
  },

  bank: async ({ query }, user) => {
    if (!canSeeFinance(user)) return null;
    const open = await query(
      `select s.date::text as day, s.description, s.amount_kobo, a.name as bank from ops.statement_lines s join ops.accounts a on a.code = s.account where s.journal_line_id is null order by s.date limit 2000`,
    );
    const { title: _, ...report } = await REPORTS.reconciliation.run(query, { from: today(), to: today() });
    return {
      file: "bank", title: "Bank matching", about: [`On ${today()}`],
      blocks: [table(report, "Reconciliation"), table({ columns: ["Date", "Bank line", "Account", "Amount"], rows: open.map((s) => [s.day, s.description, s.bank, kobo(s.amount_kobo)]) }, "On the statement, not in our books")],
    };
  },

  team: async ({ query }, user) => {
    if (!has(user, "director")) return null;
    const rows = await query("select name, email, role, extra_roles, active, historical from ops.users where email not like '%@system.invalid' and not referrer order by historical, active desc, name");
    return {
      file: "staff", title: "Staff",
      blocks: [table({
        columns: ["Name", "Email", "Roles", "Access"],
        rows: rows.map((u) => [u.name, u.historical ? "" : u.email, [u.role, ...u.extra_roles].map((r: Role) => ROLES[r]).join(", "), u.historical ? "Past seller, no login" : u.active ? "Can log in" : "Removed"]),
      })],
    };
  },

  audit: async ({ query }, user, search) => {
    if (!has(user, "director")) return null;
    const rows = await auditRows(query, { ...search, limit: 2000 });
    return {
      file: "audit-log", title: "Audit log", about: [auditFilter(search), ...(rows.length === 2000 ? ["The latest 2,000 records"] : [])].filter(Boolean) as string[],
      blocks: [table({ columns: ["When", "Order", "What", "By"], rows: rows.map((r) => [when(r.created_at), r.number ?? "", r.event, r.name ?? "Nobody logged in"]) })],
    };
  },
};

// ---------- the audit log ----------

export const AUDIT_KINDS = {
  "": "Everything", order: "Orders", change: "Books, products and website", security: "Logins and accounts", read: "Records opened", migration: "Signed from old records",
};
const auditFilter = ({ kind, person }: Search) => [AUDIT_KINDS[(kind ?? "") as keyof typeof AUDIT_KINDS], person && "one person's sales"].filter(Boolean).join(", ");

/** `person` keeps only what happened to the sales that belong to one seller. */
export function auditRows(q: Database["query"], { kind = "", before, person, limit = 100 }: { kind?: string; before?: string; person?: string; limit?: number }) {
  const start = before && !Number.isNaN(Date.parse(before)) ? new Date(before).toISOString() : null;
  return q(
    `select * from (
       select 'e' || e.id as id, 'order' as kind, e.actor_name as name, e.actor_role as role,
              replace(e.action, '_', ' ') || coalesce(', version ' || e.doc_version, '') || case when e.note <> '' then ': ' || e.note else '' end as event,
              e.ip, e.created_at, o.id as order_id, o.number, o.attributed_to::text as seller,
              e.actor_name = 'system:migration' and e.action like '%signed' as migration, '' as agent
       from ops.events e join ops.orders o on o.id = e.order_id
       union all
       select 's' || l.id, l.kind, u.name, u.role, l.event, l.ip, l.created_at, null, null, null, false, l.agent
       from ops.security_log l left join ops.users u on u.id = l.user_id) x
     where ($1 = '' or kind = $1 or ($1 = 'migration' and migration)) and ($2::timestamptz is null or created_at < $2::timestamptz) and ($3 = '' or seller = $3)
     order by created_at desc, id desc limit $4`,
    [kind, start, person ?? "", limit],
  );
}

export { whoList };
