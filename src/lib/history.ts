import type { Database, Query, Row } from "./db.ts";
import { refuse } from "./input.ts";
import { gridOf, readDay } from "./pages.ts";
import { SELLERS, lineTotal, naira, parseNaira, parseQuantity, rolesOf, today, type User } from "./rules.ts";
import { isPrint, readTables } from "./statement.ts";

// Records from before this app: sales, payments made and money received, brought in from one document.
// This file reads and checks them. history-post.ts puts them in the books and takes them out again.

export type SheetKind = "sales" | "payments" | "receipts" | "skip";
type Real = Exclude<SheetKind, "skip">;
export type Sheet = { name: string; kind: SheetKind; columns: Record<string, number>; headers: string[]; rows: string[][]; off: number[] };
export type Choices = {
  sellers: Record<string, string>; products: Record<string, string>; categories: Record<string, string>; accounts: Record<string, string>;
  opening: Record<string, string>; commission: boolean; receipts: "" | "inside" | "separate" | "none";
};
export type Problem = { sheet: number; row: number; field: string; text: string };
export const NO_CHOICES: Choices = { sellers: {}, products: {}, categories: {}, accounts: {}, opening: {}, commission: true, receipts: "" };

type Field = { name: string; find: RegExp; must?: boolean };
export const FIELDS: Record<Real, Record<string, Field>> = {
  sales: {
    date: { name: "Date", find: /date|^day$/i, must: true },
    customer: { name: "Customer", find: /customer|client|buyer/i, must: true },
    phone: { name: "Customer phone", find: /phone|mobile|tel/i },
    ref: { name: "Sale number", find: /order|invoice|txn|transaction|receipt no|^(no|ref|s\/n|id|#)\.?$/i },
    product: { name: "Product", find: /product|item|goods|sku|description/i, must: true },
    quantity: { name: "Quantity", find: /qty|quantity|units sold|cartons|^bags$/i, must: true },
    unit: { name: "Unit", find: /^unit$|unit of|uom|pack/i },
    price: { name: "Price for one", find: /price|rate/i, must: true },
    total: { name: "Total", find: /total|amount|value/i, must: true },
    seller: { name: "Seller", find: /seller|sales ?(rep|person|man|woman)|marketer|attributed|sold by|rep$/i, must: true },
    fulfilment: { name: "Delivery or pickup", find: /deliver|pickup|fulfil/i },
    method: { name: "How the customer paid", find: /method|mode|paid by|payment type/i },
    account: { name: "Paid into", find: /account|bank|paid into/i },
    reference: { name: "Payment reference", find: /payment ref|transfer ref|reference/i },
  },
  payments: {
    date: { name: "Date", find: /date|^day$/i, must: true },
    payee: { name: "Who was paid", find: /payee|paid to|supplier|vendor|beneficiary|recipient/i, must: true },
    amount: { name: "Amount", find: /amount|total|value|paid$/i, must: true },
    method: { name: "How", find: /method|mode|paid by|payment type/i, must: true },
    cheque: { name: "Cheque number", find: /cheque|check no/i },
    reference: { name: "Transfer reference", find: /ref/i },
    category: { name: "What for", find: /category|type|purpose|expense/i, must: true },
    account: { name: "Paid from", find: /account|bank|paid from/i, must: true },
    cleared: { name: "Day the cheque cleared", find: /clear/i },
    details: { name: "Details", find: /description|detail|note|narration/i },
  },
  receipts: {
    date: { name: "Date", find: /date|^day$/i, must: true },
    payer: { name: "Who paid", find: /payer|customer|client|received from|from/i, must: true },
    amount: { name: "Amount", find: /amount|total|value|received/i, must: true },
    method: { name: "How", find: /method|mode|payment type/i, must: true },
    reference: { name: "Reference", find: /payment ref|transfer ref|reference|cheque/i },
    account: { name: "Paid into", find: /account|bank|paid into/i, must: true },
    sale: { name: "Sale number", find: /order|invoice|sale|txn/i },
  },
};
export const HEADING_WORDS = /date|customer|client|product|item|qty|quantity|price|total|amount|seller|payee|supplier|method|category|account|bank|reference|payer/i;

// ---------- reading the file ----------

export const squash = (value: string) => value.replace(/\s+/g, " ").trim();
export const key = (value: string) => squash(value).toLowerCase();

/** Which column holds which field, going by the headings. A column is used once. */
export function mapColumns(kind: Real, headers: string[]) {
  const columns: Record<string, number> = {};
  // The unit price must not be taken for the unit, nor the cheque number for a reference, so the exact ones go first.
  const first = { sales: ["price", "seller", "method", "ref", "quantity"], payments: ["cleared", "cheque", "method"], receipts: ["reference", "sale", "method"] }[kind];
  for (const field of [...first, ...Object.keys(FIELDS[kind]).filter((f) => !first.includes(f))]) {
    const at = headers.findIndex((h, i) => !Object.values(columns).includes(i) && FIELDS[kind][field].find.test(h.trim()));
    if (at >= 0) columns[field] = at;
  }
  return columns;
}
const missing = (kind: Real, columns: Record<string, number>) => Object.keys(FIELDS[kind]).filter((f) => FIELDS[kind][f].must && !(f in columns));

export function toSheet(name: string, rows: string[][]): Sheet {
  const score = (row: string[]) => row.filter((c) => HEADING_WORDS.test(c)).length;
  const at = rows.slice(0, 40).reduce((best, row, i) => (score(row) > score(rows[best]) ? i : best), 0);
  const headers = (rows[at] ?? []).map(squash);
  const lost = (k: Real) => missing(k, mapColumns(k, headers)).length / Object.values(FIELDS[k]).filter((f) => f.must).length;
  const hint = /receipt|received|money in/i.test(name) ? "receipts" : /payment|expense|cost/i.test(name) ? "payments" : /sale|order/i.test(name) ? "sales" : null;
  const best = (["sales", "payments", "receipts"] as const).toSorted((a, b) => lost(a) - lost(b))[0];
  const kind: SheetKind = hint ?? (lost(best) <= 0.5 ? best : "skip");
  const body = rows.slice(at + 1).map((r) => headers.map((_, i) => squash(r[i] ?? "")));
  const off = body.flatMap((r, i) => (r.every((c) => !c) || /^(grand |sub)?total/i.test(r.find((c) => c) ?? "") ? [i] : []));
  return { name: name || "The table", kind, headers, columns: kind === "skip" ? {} : mapColumns(kind, headers), rows: body, off };
}

export async function readHistory(data: Uint8Array, password?: string): Promise<Sheet[]> {
  const read = await readTables(data, password, true);
  return toSheets(isPrint(read) ? [{ name: "", rows: gridOf(read, HEADING_WORDS) }] : read);
}
export function toSheets(tables: { name: string; rows: string[][] }[]) {
  const sheets = tables.filter((t) => t.rows.length > 1).map((t) => toSheet(t.name, t.rows));
  if (!sheets.length) refuse("No table was found in that file.");
  if (sheets.reduce((n, s) => n + s.rows.length, 0) > 8000) refuse("Bring in at most 8,000 rows at a time. Split the file into parts of the year.");
  return sheets;
}

// ---------- understanding each row ----------

type Where = { sheet: number; row: number };
export type Sale = Where & {
  day: string; customer: string; phone: string; ref: string; product: string; milli: number; unit: string; price: number; total: number;
  seller: string; pickup: boolean; method: string; account: string; reference: string;
};
export type Paid = Where & { day: string; payee: string; amount: number; method: string; reference: string; category: string; account: string; cleared: string | null; details: string };
type Receipt = Where & { day: string; payer: string; amount: number; method: string; reference: string; account: string; sale: string };
export type Order = Omit<Sale, "product" | "milli" | "unit" | "price"> & { lines: Sale[] };

const methodOf = (value: string) =>
  /cash/i.test(value) ? "cash" : /che(que|ck)|chq/i.test(value) ? "cheque" : /pos|card/i.test(value) ? "pos" : /transfer|trf|bank|online|ussd|nip/i.test(value) ? "transfer" : "";

const CATEGORY: [RegExp, string][] = [
  [/goods|stock|inventory|purchase|shipment/i, "1200"], [/transport|deliver|logistic|freight|haul/i, "6020"], [/salar|wage|staff/i, "6010"],
  [/rent|lease/i, "6000"], [/utilit|electric|water|internet|diesel|fuel|power/i, "6030"], [/tax|levy|vat|paye/i, "6070"],
  [/commission/i, "6060"], [/bank charge|charges/i, "6050"], [/office|stationer|admin/i, "6040"], [/other|misc|sundr/i, "6090"],
];

async function known(q: Query) {
  return {
    users: await q("select id, name, role, extra_roles, active, historical from ops.users where email not like '%@system.invalid' order by historical, name"),
    products: await q("select id, name, unit, cost_kobo, unit_kg, active from ops.products order by lower(name)"),
    accounts: await q("select code, name, type, is_bank from ops.accounts where active order by code"),
  };
}
type Known = Awaited<ReturnType<typeof known>>;

/** For each name in the document, what it stands for: what the person chose, or the same name in the app. */
function resolver(k: Known, choices: Choices) {
  const director = k.users.find((u) => u.role === "director" && u.active);
  const banks = k.accounts.filter((a) => a.is_bank);
  const usable = (code?: string) => k.accounts.find((a) => a.code === code && (a.type === "expense" || a.code === "1200"))?.code as string | undefined;
  return {
    seller: (name: string): string => {
      const chosen = choices.sellers[key(name)];
      if (chosen === "new") return "new";
      if (chosen === "director") return director?.id ?? "";
      const user = k.users.find((u) => (chosen ? u.id === chosen : key(u.name) === key(name)));
      return user && rolesOf(user as User).some((r) => SELLERS.includes(r)) ? user.id : "";
    },
    product: (name: string): string => {
      const chosen = choices.products[key(name)];
      return chosen === "new" ? "new" : (k.products.find((p) => (chosen ? p.id === chosen : key(p.name) === key(name)))?.id ?? "");
    },
    category: (name: string): string =>
      usable(choices.categories[key(name)]) ?? usable(k.accounts.find((a) => key(a.name) === key(name))?.code) ?? usable(CATEGORY.find(([words]) => words.test(name))?.[1]) ?? "",
    account: (name: string, method: string): string => {
      const chosen = choices.accounts[key(name)];
      if (!name.trim() && method === "cash") return "1000";
      if (chosen) return banks.find((a) => a.code === chosen)?.code ?? "";
      if (!name.trim()) return "";
      return banks.find((a) => key(a.name) === key(name) || a.code === name.trim())?.code ?? (/^cash/i.test(name.trim()) ? "1000" : "");
    },
  };
}

export const dayBefore = (day: string) => new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
const orderKey = (o: { day: string; customer: string; total: number; lines: { product: string; milli: number }[] }) =>
  [o.day, key(o.customer), o.total, o.lines.map((l) => `${key(l.product)} ${l.milli}`).sort().join("+")].join("|");
export const signedNaira = (value: string) => {
  const kobo = parseNaira(value.trim().replace(/^-/, ""));
  return kobo === null ? null : kobo * (value.trim().startsWith("-") ? -1 : 1);
};

/** Reads every row and says what is wrong with it. Nothing can be brought in while anything is. */
export async function check(q: Query, sheets: Sheet[], choices: Choices) {
  const k = await known(q);
  const resolve = resolver(k, choices);
  const problems: Problem[] = [];
  const notes: string[] = [];
  const names = { sellers: new Map<string, string>(), products: new Map<string, string>(), categories: new Map<string, string>(), accounts: new Map<string, string>() };
  const [sales, paid, receipts]: [Sale[], Paid[], Receipt[]] = [[], [], []];
  const now = today();
  const years = new Map<string, number>();

  for (const [s, sheet] of sheets.entries()) {
    if (sheet.kind === "skip") continue;
    const kind = sheet.kind;
    const lost = missing(kind, sheet.columns);
    if (lost.length) {
      problems.push({ sheet: s, row: -1, field: "", text: `"${sheet.name}" has no column for ${lost.map((f) => FIELDS[kind][f].name.toLowerCase()).join(", ")}.` });
      continue;
    }
    for (const [r, row] of sheet.rows.entries()) {
      if (sheet.off.includes(r)) continue;
      const at = { sheet: s, row: r };
      const cell = (field: string) => (field in sheet.columns ? (row[sheet.columns[field]] ?? "").trim() : "");
      let fine = true;
      const bad = (field: string, text: string) => {
        problems.push({ ...at, field, text });
        fine = false;
      };
      const need = (field: string) => {
        if (!cell(field)) bad(field, `${FIELDS[kind][field].name} is missing.`);
        return cell(field);
      };
      const dated = (field: string) => {
        const found = readDay(cell(field))?.on ?? "";
        if (!found) bad(field, cell(field) ? `"${cell(field)}" is not a date.` : "The date is missing.");
        else if (found > now) bad(field, `${found} has not happened yet, so this is a plan and not a record.`);
        return found;
      };
      const money = (field: string) => {
        const kobo = parseNaira(cell(field));
        if (!kobo) bad(field, cell(field) ? `"${cell(field)}" is not an amount.` : "The amount is missing.");
        return kobo ?? 0;
      };
      const day = dated("date");
      if (day) years.set(day.slice(0, 4), (years.get(day.slice(0, 4)) ?? 0) + 1);
      const method = methodOf(cell("method"));
      if (kind === "sales") {
        const [customer, product, seller] = [need("customer"), need("product"), need("seller")];
        const milli = parseQuantity(cell("quantity")) ?? 0;
        if (!milli) bad("quantity", `"${cell("quantity")}" is not a quantity.`);
        const [price, total] = [money("price"), money("total")];
        if (milli && price && total && lineTotal(milli, price) !== total) {
          bad("total", `${cell("quantity")} at ${naira(price)} is ${naira(lineTotal(milli, price))}, not ${naira(total)}.`);
        }
        if (seller) names.sellers.set(key(seller), seller);
        if (product) names.products.set(key(product), product);
        if (choices.receipts === "inside") {
          if (!method) bad("method", "Say how the customer paid: cash, transfer, POS or cheque.");
          else if (cell("account") || method !== "cash") names.accounts.set(key(cell("account")), cell("account"));
        }
        if (fine) {
          sales.push({
            ...at, day, customer, phone: cell("phone"), ref: cell("ref"), product, milli, unit: cell("unit"), price, total, seller,
            pickup: !/deliver/i.test(cell("fulfilment")), method, account: cell("account"), reference: cell("reference"),
          });
        }
        continue;
      }
      if (!method) bad("method", `"${cell("method")}" is not cash, transfer or cheque.`);
      const account = cell("account");
      if (account || method !== "cash") names.accounts.set(key(account), account);
      const amount = money("amount");
      if (kind === "receipts") {
        const payer = need("payer");
        if (fine) receipts.push({ ...at, day, payer, amount, method, reference: cell("reference"), account, sale: cell("sale") });
        continue;
      }
      const [payee, category] = [need("payee"), need("category")];
      if (category) names.categories.set(key(category), category);
      const cheque = cell("cheque") || cell("reference");
      if (method === "cheque" && !cheque) bad("cheque" in sheet.columns ? "cheque" : "reference", "The cheque number is missing.");
      const cleared = cell("cleared") ? dated("cleared") || null : null;
      if (fine) {
        paid.push({
          ...at, day, payee, amount, method: method === "pos" ? "transfer" : method, reference: method === "cheque" ? cheque : cell("reference"),
          category, account, cleared, details: cell("details"),
        });
      }
    }
  }

  // Rows of one sale share its number.
  const orders: Order[] = [];
  const byRef = new Map<string, Order>();
  for (const l of sales) {
    const had = l.ref ? byRef.get(key(l.ref)) : undefined;
    if (!had) {
      const order: Order = { ...l, lines: [l] };
      orders.push(order);
      if (l.ref) byRef.set(key(l.ref), order);
    } else if (had.day !== l.day || key(had.customer) !== key(l.customer) || key(had.seller) !== key(l.seller)) {
      problems.push({ sheet: l.sheet, row: l.row, field: "ref", text: `Sale ${l.ref} also appears with a different date, customer or seller.` });
    } else {
      had.lines.push(l);
      had.total += l.total;
    }
  }

  // What is already in the app.
  const already = new Map<string, string>();
  for (const o of await q(
    `select o.number, o.sold_on::text as day, o.customer_name, d.content from ops.orders o
     join ops.documents d on d.order_id = o.id and d.kind = 'invoice' and d.status = 'signed' where o.sold_on is not null and o.status <> 'cancelled'`,
  )) {
    const { items, total } = JSON.parse(o.content) as { items: { product: string; quantity: string }[]; total: number };
    already.set(orderKey({ day: o.day, customer: o.customer_name, total, lines: items.map((i) => ({ product: i.product, milli: parseQuantity(i.quantity)! })) }), o.number);
  }
  const twins = new Set<string>();
  let same = 0;
  for (const o of orders) {
    const mark = orderKey(o);
    if (already.has(mark)) problems.push({ sheet: o.sheet, row: o.row, field: "customer", text: `This sale is already in the app as ${already.get(mark)}. Leave the row out.` });
    if (!o.ref && twins.has(mark)) same++;
    twins.add(mark);
  }
  if (same) notes.push(`${same === 1 ? "1 sale looks" : `${same} sales look`} exactly like another on the same day. They are kept unless you leave them out.`);
  const bills = new Set(
    (await q("select paid_on::text as day, supplier, amount_kobo, reference from ops.bills where voided_at is null and paid_on is not null"))
      .map((b) => [b.day, key(b.supplier), Number(b.amount_kobo), key(b.reference)].join("|")),
  );
  for (const p of paid) {
    if (bills.has([p.day, key(p.payee), p.amount, key(p.reference)].join("|"))) {
      problems.push({ sheet: p.sheet, row: p.row, field: "payee", text: "This payment is already in the app. Leave the row out." });
    }
  }

  // Money received, put against the sales it was for.
  const settled: { day: string; method: string; reference: string; account: string; order: Order; amount: number }[] = [];
  if (choices.receipts === "inside") for (const o of orders) settled.push({ ...o, order: o, amount: o.total });
  if (choices.receipts === "separate") {
    const left = new Map(orders.map((o) => [o, o.total]));
    const oldest = (a: { day: string }, b: { day: string }) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
    for (const r of receipts.toSorted(oldest)) {
      const named = r.sale ? byRef.get(key(r.sale)) : undefined;
      if (r.sale && !named) {
        problems.push({ sheet: r.sheet, row: r.row, field: "sale", text: `Sale ${r.sale} is not in this document.` });
        continue;
      }
      let rest = r.amount;
      for (const order of named ? [named] : orders.filter((o) => key(o.customer) === key(r.payer)).sort(oldest)) {
        const amount = Math.min(rest, left.get(order)!);
        if (!amount) continue;
        settled.push({ ...r, order, amount });
        left.set(order, left.get(order)! - amount);
        rest -= amount;
      }
      if (rest) problems.push({ sheet: r.sheet, row: r.row, field: "amount", text: `${naira(rest)} of this is more than ${r.payer} bought${named ? " in that sale" : ""}.` });
    }
  }

  // Questions that only a person can answer.
  const ask: string[] = [];
  const common = [...years.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (years.size > 1) ask.push(`Dates fall in ${[...years.keys()].sort().join(" and ")}, and most are in ${common}. Bring in one year at a time.`);
  if (orders.length && !choices.receipts) ask.push("Say how customers' payments are written in this document.");
  for (const name of names.sellers.values()) if (!resolve.seller(name)) ask.push(`Say who ${name} is.`);
  for (const name of names.products.values()) if (!resolve.product(name)) ask.push(`Say what product ${name} is.`);
  for (const name of names.categories.values()) if (!resolve.category(name)) ask.push(`Say what ${name} was for.`);
  for (const name of names.accounts.values()) if (!resolve.account(name, "")) ask.push(name ? `Say which account ${name} is.` : "Some rows do not name an account. Say which one they used.");
  const days = [...orders, ...paid, ...receipts].map((x) => x.day).sort();
  const used = [...new Set([...paid, ...settled].map((r) => resolve.account(r.account, r.method)).filter(Boolean))].sort();
  for (const code of used) {
    if (signedNaira(choices.opening[code] ?? "") === null) ask.push(`Enter what was in ${k.accounts.find((a) => a.code === code)!.name} at the end of ${dayBefore(days[0])}.`);
  }
  if (days.length) {
    const closed = await q("select period from ops.closed_periods where period between $1 and $2 order by 1", [dayBefore(days[0]).slice(0, 7), days.at(-1)!.slice(0, 7)]);
    if (closed.length) ask.push(`The books for ${closed.map((c) => c.period).join(", ")} are closed. Open them again first.`);
  } else if (!problems.length) ask.push("Nothing to bring in has been found.");

  // The same product at several prices: worth a look.
  const prices = new Map<string, Set<number>>();
  for (const l of sales) prices.set(key(l.product), (prices.get(key(l.product)) ?? new Set()).add(l.price));
  for (const [name, set] of prices) {
    if (set.size > 1) notes.push(`${names.products.get(name)} was sold at ${set.size} different prices, from ${naira(Math.min(...set))} to ${naira(Math.max(...set))}.`);
  }
  const list = (map: Map<string, string>) => [...map.values()].sort();
  return {
    problems, notes, ask, orders, paid, settled, resolve, known: k, first: days[0] ?? null, last: days.at(-1) ?? null, accounts: used,
    names: { sellers: list(names.sellers), products: list(names.products), categories: list(names.categories), accounts: list(names.accounts) },
    totals: {
      sales: orders.length, sold: orders.reduce((t, o) => t + o.total, 0), payments: paid.length, spent: paid.reduce((t, p) => t + p.amount, 0),
      received: settled.reduce((t, x) => t + x.amount, 0),
    },
    ready: !problems.length && !ask.length,
  };
}

// ---------- keeping a draft ----------

export async function importRow(q: Query, id: string, status: "draft" | "confirmed" = "draft"): Promise<Row> {
  const [row] = await q("select * from ops.data_imports where id::text = $1 for update", [id]);
  if (!row) return refuse("That import was not found.");
  if (row.status !== status) refuse(status === "draft" ? "This import has already been decided." : "Only an import that is in the books can be undone.");
  return row;
}

export async function startHistory(q: Query, user: User, name: string, sheets: Sheet[]) {
  const [row] = await q("insert into ops.data_imports (file_name, sheets, choices, created_by) values ($1,$2::jsonb,$3::jsonb,$4) returning id", [
    name.slice(0, 200), JSON.stringify(sheets), JSON.stringify(NO_CHOICES), user.id,
  ]);
  return row.id as string;
}

export type Edit = { sheet: number; row: number; column: number; value: string };
export type Changes = { edits: Edit[]; off: Record<number, number[]>; kinds: Record<number, SheetKind>; columns: Record<number, Record<string, number>>; choices: Choices };
const WIDEST = 60;

/** Saves what the person corrected. */
export async function saveHistory(database: Database, id: string, changes: Changes) {
  await database.tx(async (q) => {
    const row = await importRow(q, id);
    const sheets = row.sheets as Sheet[];
    for (const [i, sheet] of sheets.entries()) {
      if (changes.off[i]) sheet.off = changes.off[i].filter((n) => Number.isInteger(n));
      const kind = changes.kinds[i];
      if (kind && kind !== sheet.kind && (kind === "skip" || Object.hasOwn(FIELDS, kind))) {
        sheet.kind = kind;
        sheet.columns = kind === "skip" ? {} : mapColumns(kind, sheet.headers);
      } else if (changes.columns[i] && sheet.kind !== "skip") {
        const fields = FIELDS[sheet.kind];
        sheet.columns = Object.fromEntries(
          Object.entries(changes.columns[i]).filter(([f, n]) => Object.hasOwn(fields, f) && Number.isInteger(n) && n >= 0 && n < WIDEST),
        );
        // Something the document does not have can be added as a new column and typed in.
        for (const [f, n] of Object.entries(sheet.columns)) while (sheet.headers.length <= n) sheet.headers.push(sheet.headers.length === n ? fields[f].name : "");
      }
    }
    for (const e of changes.edits) {
      const cells = sheets[e.sheet]?.rows[e.row];
      if (!cells || !Number.isInteger(e.column) || e.column < 0 || e.column >= WIDEST) continue;
      while (cells.length <= e.column) cells.push("");
      cells[e.column] = squash(String(e.value)).slice(0, 300);
    }
    await q("update ops.data_imports set sheets = $2::jsonb, choices = $3::jsonb where id = $1", [
      row.id, JSON.stringify(sheets), JSON.stringify({ ...NO_CHOICES, ...changes.choices }),
    ]);
  });
}

export async function discardHistory(q: Query, id: string) {
  const row = await importRow(q, id);
  await q("update ops.data_imports set status = 'discarded', sheets = '[]' where id = $1", [row.id]);
  return `Discarded the draft import of ${row.file_name}`;
}
