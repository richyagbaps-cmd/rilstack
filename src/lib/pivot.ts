import type { Query, Row } from "./db.ts";
import type { Report } from "./finance.ts";
import { isDate } from "./input.ts";
import { ROLES, has, naira, sourceName, today, type Role, type User } from "./rules.ts";

// Every sales and payment report is this one table, cut a different way.

/** Something that happened once: a product on an invoice, a payment, or commission on a sale. */
export type Fact = { day: string; ordered?: string; amount: number; quantity: number; weight: number; order: string; entry: string; title: string; is: Record<string, string> };
export type Kind = "sales" | "payments" | "commission" | "cash";

const week = (day: string) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return `Week of ${d.toISOString().slice(0, 10)}`;
};
const TIME: Record<string, string> = { day: "Day", week: "Week", month: "Month", quarter: "Quarter", year: "Year" };
const times = (day: string) => ({
  day, week: week(day), month: day.slice(0, 7), quarter: `${day.slice(0, 4)} Q${Math.ceil(Number(day.slice(5, 7)) / 3)}`, year: day.slice(0, 4),
});
const PERSON = { seller: "Who sold it", role: "Their role" };
export const DIMENSIONS: Record<Kind, Record<string, string>> = {
  sales: { ...TIME, ...PERSON, submitter: "Who typed the order", product: "Product", category: "Product type", customer: "Customer", source: "Where the order came from", method: "How they paid" },
  payments: { ...TIME, payee: "Who was paid", category: "What for", method: "How", account: "Paid from", bill: "Bill" },
  commission: { ...TIME, ...PERSON, product: "Product", category: "Product type", customer: "Customer" },
  cash: { ...TIME, way: "In or out", category: "What for", payee: "Who", method: "How", account: "Account" },
};

type Measure = { name: string; money?: boolean; of: (facts: Fact[], all: Fact[]) => number; text?: (n: number) => string };
const sum = (facts: Fact[]) => facts.reduce((t, f) => t + f.amount, 0);
const orders = (facts: Fact[]) => new Set(facts.map((f) => f.order)).size;
const count = (facts: Fact[]) => facts.reduce((t, f) => t + f.weight, 0);
const plain = (n: number) => n.toLocaleString("en-NG", { maximumFractionDigits: 3 });
const each = (total: number, n: number) => (n > 0 ? Math.round(total / n) : 0);
const share: Measure = { name: "Share", of: (f, all) => (sum(all) ? (sum(f) / sum(all)) * 100 : 0), text: (n) => `${n.toFixed(1)}%` };
export const MEASURES: Record<Kind, Record<string, Measure>> = {
  sales: {
    amount: { name: "Sales", money: true, of: sum }, units: { name: "Units", of: (f) => f.reduce((t, x) => t + x.quantity, 0) },
    count: { name: "Orders", of: orders }, average: { name: "Average order", money: true, of: (f) => each(sum(f), orders(f)) }, share,
  },
  payments: {
    amount: { name: "Paid", money: true, of: sum }, count: { name: "Payments", of: count },
    average: { name: "Average payment", money: true, of: (f) => each(sum(f), count(f)) }, share,
    last: { name: "Last paid", of: (f) => Math.max(0, ...f.map((x) => Date.parse(x.day))), text: (n) => (n ? new Date(n).toISOString().slice(0, 10) : "") },
  },
  commission: { amount: { name: "Commission", money: true, of: sum }, count: { name: "Sales", of: orders }, share },
  cash: {
    amount: { name: "Net movement", money: true, of: sum },
    in: { name: "Money in", money: true, of: (f) => sum(f.filter((x) => x.is.way === "In")) },
    out: { name: "Money out", money: true, of: (f) => -sum(f.filter((x) => x.is.way === "Out")) },
    count: { name: "Movements", of: count },
  },
};
export const KIND_NAMES: Record<Kind, string> = { sales: "Sales", payments: "Payments", commission: "Commission", cash: "Cash movement" };

// ---------- what to show, kept in the page's address ----------

export type Pivot = {
  kind: Kind; from: string; to: string; rows: string[]; cols: string; show: string[]; filters: Record<string, string>;
  /** Sales dated by the order instead of the signed invoice. */
  ordered: boolean;
};

export function period(name: string, now = today()): [string, string] {
  const [y, m] = [now.slice(0, 4), Number(now.slice(5, 7))];
  const start = {
    today: now, week: week(now).slice(8), month: `${now.slice(0, 7)}-01`,
    quarter: `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, "0")}-01`, year: `${y}-01-01`, all: "2000-01-01",
  }[name];
  return [start ?? `${y}-01-01`, now];
}
export const PERIODS = { today: "Today", week: "This week", month: "This month", quarter: "This quarter", year: "This year", all: "Everything" };

/** Reads an address and drops whatever does not exist. */
export function readPivot(search: Record<string, string | undefined>, fixed: Partial<Pivot> = {}): Pivot {
  const kind = fixed.kind ?? ((Object.hasOwn(DIMENSIONS, search.kind ?? "") ? search.kind : "sales") as Kind);
  const list = (value: string | undefined, known: object, max: number) =>
    [...new Set((value ?? "").split(",").filter((v) => Object.hasOwn(known, v)))].slice(0, max);
  const [from, to] = period(Object.hasOwn(PERIODS, search.period ?? "") ? search.period! : "year");
  const rows = list(search.rows, DIMENSIONS[kind], 3);
  const show = list(search.show, MEASURES[kind], 5);
  const filters: Record<string, string> = {};
  for (const dim of Object.keys(DIMENSIONS[kind])) if (search[`f_${dim}`]) filters[dim] = search[`f_${dim}`]!;
  return {
    kind, filters, ordered: search.ordered === "1",
    from: isDate(search.from) ? search.from! : from, to: isDate(search.to) ? search.to! : to,
    rows: rows.length ? rows : [kind === "sales" || kind === "commission" ? "seller" : kind === "cash" ? "month" : "payee"],
    cols: Object.hasOwn(DIMENSIONS[kind], search.cols ?? "") ? search.cols! : "",
    show: show.length ? show : ["amount"], ...fixed,
  };
}

export function address(p: Pivot, filters: Record<string, string> = {}) {
  const query = new URLSearchParams({ kind: p.kind, from: p.from, to: p.to, rows: p.rows.join(","), show: p.show.join(",") });
  if (p.cols) query.set("cols", p.cols);
  if (p.ordered) query.set("ordered", "1");
  for (const [dim, value] of Object.entries({ ...p.filters, ...filters })) query.set(`f_${dim}`, value);
  return query.toString();
}

/** In words, for the top of a page or a PDF. */
export const describe = (p: Pivot) =>
  [
    p.from <= "2000-01-01" ? `Up to ${p.to}` : `${p.from} to ${p.to}`, p.ordered && "dated by order",
    ...Object.entries(p.filters).map(([dim, value]) => `${DIMENSIONS[p.kind][dim].toLowerCase()}: ${label(dim, value)}`),
  ].filter(Boolean).join(", ");

// ---------- who may see what ----------

/** "own" is only the sales that belong to this person. */
export function reach(user: User, kind: Kind): "all" | "own" | null {
  if (has(user, "director", "accountant")) return "all";
  if (kind === "sales" && has(user, "marketing_manager")) return "all";
  if ((kind === "sales" || kind === "commission") && has(user, "field_marketer", "marketing_officer", "marketing_manager")) return "own";
  return null;
}

// ---------- facts ----------

const blank = (value: string | null | undefined) => value || "Not given";

async function load(q: Query, kind: Kind, from: string, to: string, ordered: boolean): Promise<Fact[]> {
  if (kind === "sales") {
    const day = ordered ? "ordered_on" : "day";
    const rows = await q(
      `select f.*, f.day::text as sold, f.ordered_on::text as ordered, p.category as type from ops.sales_facts f
       left join ops.products p on lower(p.name) = lower(f.product) where f.${day} between $1::date and $2::date order by f.${day}, f.order_number`,
      [from, to],
    );
    return rows.map((r) => ({
      day: ordered ? r.ordered : r.sold, amount: Number(r.amount), quantity: Number(r.quantity), weight: 1, order: r.order_id, entry: "",
      title: `${r.order_number}, invoice ${r.invoice}`,
      is: {
        ...times(ordered ? r.ordered : r.sold), seller: blank(r.seller), role: r.seller_role ? ROLES[r.seller_role as Role] : "Not given",
        seller_id: r.seller_id, submitter: r.submitter, product: r.unit ? `${r.product} (${r.unit})` : r.product, category: blank(r.type),
        customer: r.customer, source: r.import_id ? "imported" : sourceName(r.source), method: blank(r.method),
      },
    }));
  }
  if (kind === "commission") {
    const rows = await q(
      `select c.*, c.sold_on::text as day, u.name as seller, u.role as seller_role, o.number as order_number, o.customer_name, d.number as invoice, d.content
       from ops.commission_entries c join ops.users u on u.id = c.user_id join ops.orders o on o.id = c.order_id join ops.documents d on d.id = c.invoice_id
       where c.sold_on between $1::date and $2::date order by c.sold_on, o.number`,
      [from, to],
    );
    const types = new Map((await q("select lower(name) as name, category from ops.products")).map((p) => [p.name, p.category]));
    return rows.flatMap((r) => {
      const { items, total } = JSON.parse(r.content) as { items: { product: string; unit: string; line_total: number }[]; total: number };
      let left = Number(r.amount_kobo);
      return items.map((item, i) => {
        // Shared over the products on the invoice, and the last one takes what rounding leaves.
        const amount = i === items.length - 1 ? left : Math.round((Number(r.amount_kobo) * item.line_total) / total);
        left -= amount;
        return {
          day: r.day, amount, quantity: 0, weight: 1, order: r.order_id, entry: "", title: `${r.order_number}, invoice ${r.invoice}${r.reversal_of ? ", taken back" : ""}`,
          is: {
            ...times(r.day), seller: r.seller, seller_id: r.user_id, role: ROLES[r.seller_role as Role], customer: r.customer_name,
            product: item.unit ? `${item.product} (${item.unit})` : item.product, category: blank(types.get(item.product.toLowerCase())),
          },
        };
      });
    });
  }
  const rows = await q("select *, day::text as on_day from ops.money_facts where day between $1::date and $2::date order by day, number", [from, to]);
  return rows.flatMap((r) => {
    // An entry that cancels a payment takes it off the payments again; it is not money coming in.
    const out = Number(r.amount) < 0 !== r.reversal;
    if (kind === "payments" && !out) return [];
    return [{
      day: r.on_day, amount: kind === "payments" ? -Number(r.amount) : Number(r.amount), quantity: 0, weight: r.reversal ? -1 : 1,
      order: "", entry: r.entry_id, title: `${r.number}, ${r.memo}${r.reference ? `, ref ${r.reference}` : ""}`,
      is: {
        ...times(r.on_day), way: out ? "Out" : "In", payee: r.payee, category: blank(r.category), method: r.method[0].toUpperCase() + r.method.slice(1),
        account: r.account_name, bill: blank(r.bill),
      },
    }];
  });
}

/** Everything in the period that this person may see, before and after the filters. */
export async function facts(q: Query, user: User, p: Pivot) {
  const limit = reach(user, p.kind);
  if (!limit) return { all: [], kept: [] };
  const all = (await load(q, p.kind, p.from, p.to, p.ordered)).filter((f) => limit === "all" || f.is.seller_id === user.id);
  return { all, kept: all.filter((f) => Object.entries(p.filters).every(([dim, value]) => f.is[dim] === value)) };
}

// ---------- the table ----------

export type Cell = { value: string | number; filters?: Record<string, string> };
export type Table = { columns: string[]; rows: Cell[][]; totals: Cell[]; /** How many columns at the front are labels. */ labels: number; max: number };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const label = (dim: string, value: string) => (dim === "month" ? `${MONTHS[Number(value.slice(5)) - 1]} ${value.slice(0, 4)}` : value);

export function pivot(p: Pivot, list: Fact[]): Table {
  const measures = p.show.map((key) => MEASURES[p.kind][key]);
  const group = (some: Fact[], dim: string) => {
    const found = new Map<string, Fact[]>();
    for (const f of some) found.set(f.is[dim], [...(found.get(f.is[dim]) ?? []), f]);
    return [...found.entries()].sort(([a, x], [b, y]) => (dim in TIME ? (a < b ? -1 : 1) : measures[0].of(y, list) - measures[0].of(x, list) || (a < b ? -1 : 1)));
  };
  const write = (m: Measure, some: Fact[]): string | number => {
    const n = m.of(some, list);
    return m.money ? n : m.text ? m.text(n) : plain(n);
  };
  const across = p.cols ? group(list, p.cols).map(([value]) => value) : [];
  if (p.cols && !(p.cols in TIME)) across.splice(40);
  const cells = (some: Fact[], at: Record<string, string>): Cell[] => [
    ...across.flatMap((value) => {
      const here = some.filter((f) => f.is[p.cols] === value);
      return measures.map((m): Cell => (here.length ? { value: write(m, here), filters: { ...at, [p.cols]: value } } : { value: "" }));
    }),
    ...measures.map((m): Cell => ({ value: write(m, some), filters: at })),
  ];
  const rows: Cell[][] = [];
  const walk = (some: Fact[], depth: number, names: string[], at: Record<string, string>) => {
    if (depth === p.rows.length) return void rows.push([...names.map((value) => ({ value })), ...cells(some, at)]);
    const dim = p.rows[depth];
    for (const [value, part] of group(some, dim)) walk(part, depth + 1, [...names, label(dim, value)], { ...at, [dim]: value });
  };
  walk(list, 0, [], {});
  const columns = [
    ...p.rows.map((dim) => DIMENSIONS[p.kind][dim]),
    ...across.flatMap((value) => measures.map((m) => (measures.length > 1 ? `${label(p.cols, value)}, ${m.name.toLowerCase()}` : label(p.cols, value)))),
    ...measures.map((m) => (p.cols ? (measures.length > 1 ? `Total, ${m.name.toLowerCase()}` : "Total") : m.name)),
  ];
  const inside = rows.flatMap((r) => r.slice(p.rows.length, p.cols ? -measures.length : undefined)).map((c) => (typeof c.value === "number" ? c.value : 0));
  return {
    columns, rows, labels: p.rows.length, max: Math.max(0, ...inside),
    totals: [...p.rows.map((_, i) => ({ value: i ? "" : "Total" })), ...cells(list, {})],
  };
}

export const asReport = (title: string, t: Table): Report => ({
  title, columns: t.columns, rows: t.rows.map((r) => r.map((c) => c.value)), totals: t.totals.map((c) => c.value),
});

/** What is behind one number: each order or payment once. */
export function behind(list: Fact[]) {
  const found = new Map<string, { day: string; title: string; who: string; amount: number; order: string; entry: string }>();
  for (const f of list) {
    const key = `${f.order || f.entry}|${f.title}`;
    const had = found.get(key);
    found.set(key, { day: f.day, title: f.title, who: f.is.customer ?? f.is.payee, order: f.order, entry: f.entry, amount: f.amount + (had?.amount ?? 0) });
  }
  return [...found.values()];
}

// ---------- the reports people ask for most ----------

type Preset = { name: string; about?: string; pivot: Partial<Pivot> & { kind: Kind }; only?: (f: Fact) => boolean; chart?: boolean; heat?: boolean };
const REPS = ["Field marketer", "Marketing officer"];
export const PRESETS: Record<string, Preset[]> = {
  sales: [
    { name: "Month by month", chart: true, pivot: { kind: "sales", rows: ["month"], show: ["amount", "count", "average"] } },
    { name: "Everyone who sells", pivot: { kind: "sales", rows: ["seller", "role"], show: ["amount", "count", "average", "share"] } },
    { name: "Sales by sales rep", about: "Field marketers and marketing officers.", only: (f) => REPS.includes(f.is.role), pivot: { kind: "sales", rows: ["seller", "role"], show: ["count", "amount", "average", "share"] } },
    { name: "Sales by anyone else", about: "Sales brought by the marketing manager or a director.", only: (f) => !REPS.includes(f.is.role), pivot: { kind: "sales", rows: ["seller", "role"], show: ["count", "amount", "average", "share"] } },
    { name: "Who sold how much each month", heat: true, pivot: { kind: "sales", rows: ["seller"], cols: "month" } },
    { name: "Best customers", pivot: { kind: "sales", rows: ["customer"], show: ["amount", "count", "share"] } },
    { name: "How customers paid", pivot: { kind: "sales", rows: ["method"], show: ["amount", "count", "share"] } },
  ],
  products: [
    { name: "Each product, month by month", heat: true, pivot: { kind: "sales", rows: ["product"], cols: "month" } },
    { name: "Top products", pivot: { kind: "sales", rows: ["product"], show: ["amount", "units", "count", "share"] } },
    { name: "Each product, year by year", pivot: { kind: "sales", rows: ["product"], cols: "year", from: "2000-01-01" } },
    { name: "Who sells what", heat: true, pivot: { kind: "sales", rows: ["product"], cols: "seller" } },
  ],
  commission: [
    { name: "Month by month", chart: true, pivot: { kind: "commission", rows: ["month"], show: ["amount", "count"] } },
    { name: "Each person, month by month", heat: true, pivot: { kind: "commission", rows: ["seller"], cols: "month" } },
    { name: "Each product", pivot: { kind: "commission", rows: ["product"], show: ["amount", "count", "share"] } },
  ],
  payments: [
    { name: "Month by month", chart: true, pivot: { kind: "payments", rows: ["month"], show: ["amount", "count"] } },
    { name: "Cash, cheque or transfer", pivot: { kind: "payments", rows: ["method"], show: ["amount", "count", "share"] } },
    { name: "What it was for", pivot: { kind: "payments", rows: ["category"], show: ["amount", "count", "share"] } },
    { name: "Payments to each person", pivot: { kind: "payments", rows: ["payee"], show: ["amount", "count", "share", "last"] } },
    { name: "Each person, month by month", heat: true, pivot: { kind: "payments", rows: ["payee"], cols: "month" } },
    { name: "Money in and out", pivot: { kind: "cash", rows: ["month"], show: ["in", "out", "amount"] } },
  ],
};

/** One ready-made report, with the dates and filters chosen on the page. */
export function presetPivot(preset: Preset, chosen: Pivot): Pivot {
  const filters = Object.fromEntries(Object.entries(chosen.filters).filter(([dim]) => dim in DIMENSIONS[preset.pivot.kind]));
  const show = chosen.show.length && chosen.show[0] !== "amount" && preset.pivot.cols && chosen.show[0] in MEASURES[preset.pivot.kind] ? [chosen.show[0]] : undefined;
  return { rows: ["seller"], cols: "", from: chosen.from, to: chosen.to, ordered: chosen.ordered, filters, ...preset.pivot, show: show ?? preset.pivot.show ?? ["amount"] };
}

export const pipeline = async (q: Query, user: User): Promise<Row[]> =>
  reach(user, "sales")
    ? q("select *, day::text as on_day from ops.pipeline where ($1::uuid is null or seller_id = $1) order by day", [reach(user, "sales") === "own" ? user.id : null])
    : [];

export const money = (value: string | number) => (typeof value === "number" ? naira(value) : value);
