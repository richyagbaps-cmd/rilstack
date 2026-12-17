import type { Database, Query, Row } from "./db.ts";
import { date, optional, refuse, text, type Input } from "./input.ts";
import { bankAccount, financeSettings, nextNumber, post, reverse } from "./ledger.ts";
import { covers, has, naira, parseNaira, today, type PricedItem, type User } from "./rules.ts";

// ---------- what the accountant and director can do ----------

type Context = { q: Query; user: User; input: Input };
/** Each returns a line for the audit log. */
type Action = { role: "accountant" | "director"; run: (c: Context) => Promise<string> };

const amountOf = (value = "") => parseNaira(value) || refuse("Enter a valid amount.");

/** "-1,250.50" or "(1,250.50)" is money out. */
function signedAmount(value: string) {
  const out = /^\s*[-(]/.test(value);
  const kobo = parseNaira(value.replace(/[-()+]/g, ""));
  return kobo ? (out ? -kobo : kobo) : null;
}

async function activeAccount(q: Query, code: string) {
  const [row] = await q("select * from ops.accounts where code = $1 and active", [code]);
  return row ?? refuse(`Choose a valid account${code && ` (${code} is not one)`}.`);
}

function period(input: Input) {
  const value = input.period ?? "";
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : refuse("Choose a month.");
}

async function bill(c: Context) {
  const [row] = await c.q(
    "select *, paid_on::text as paid from ops.bills where id::text = $1 and voided_at is null for update",
    [c.input.bill_id ?? ""],
  );
  return row ?? refuse("That bill was not found.");
}

async function payBill({ q, user, input }: Context, row: Row, paidOn: string) {
  const account = await bankAccount(q, input.account ?? "");
  if (paidOn > today()) refuse("The payment date cannot be in the future.");
  const amount = Number(row.amount_kobo);
  await post(q, user, {
    date: paidOn,
    memo: `Paid ${row.supplier}, ${row.number}`,
    source_type: "bill_payment",
    source_id: row.id,
    lines: [{ account: "2000", debit: amount }, { account, credit: amount }],
  });
  await q("update ops.bills set paid_on = $2 where id = $1", [row.id, paidOn]);
}

const ACTIONS: Record<string, Action> = {
  journal: {
    role: "accountant",
    run: async ({ q, user, input }) => {
      const on = date(input, "date", "date");
      if (on > today()) refuse("The date cannot be in the future.");
      const memo = text(input, "memo", "A description");
      let rows: Input[];
      try {
        rows = JSON.parse(input.lines ?? "[]");
      } catch {
        return refuse("The lines could not be read.");
      }
      if (!Array.isArray(rows) || rows.length > 100) refuse("The lines could not be read.");
      const lines = [];
      for (const row of rows) {
        const [debit, credit] = [String(row?.debit ?? "").trim(), String(row?.credit ?? "").trim()];
        if (!debit && !credit) continue;
        if (debit && credit) refuse("Each line takes a debit or a credit, not both.");
        const account = (await activeAccount(q, String(row.account ?? ""))).code as string;
        lines.push(debit ? { account, debit: amountOf(debit) } : { account, credit: amountOf(credit) });
      }
      if (lines.length < 2) refuse("An entry needs at least two lines.");
      await post(q, user, { date: on, memo, source_type: "manual", lines });
      return `Posted a journal entry: ${memo}`;
    },
  },
  reverse: {
    role: "accountant",
    run: async ({ q, user, input }) => {
      const reason = text(input, "note", "A reason");
      const [entry] = await q("select * from ops.journal_entries where id::text = $1", [input.entry_id ?? ""]);
      if (entry?.source_type !== "manual" || entry.reverses) {
        refuse("Only manual entries are reversed here. Others are corrected on their order or bill.");
      }
      await reverse(q, user, [entry.id], reason);
      return `Reversed ${entry.number}: ${reason}`;
    },
  },

  add_bill: {
    role: "accountant",
    run: async (c) => {
      const { q, user, input } = c;
      const supplier = text(input, "supplier", "Supplier");
      const category = await activeAccount(q, input.category ?? "");
      if (category.type !== "expense" && category.code !== "1200") refuse("Choose an expense or inventory.");
      const amount = amountOf(input.amount);
      const on = date(input, "billed_on", "bill date");
      if (on > today()) refuse("The bill date cannot be in the future.");
      const due = input.due_on ? date(input, "due_on", "due date") : null;
      const [row] = await q(
        `insert into ops.bills (number, supplier, description, category, amount_kobo, billed_on, due_on, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
        [await nextNumber(q, "BIL"), supplier, optional(input, "description"), category.code, amount, on, due, user.id],
      );
      await post(q, user, {
        date: on,
        memo: `${supplier}, ${row.number}${row.description && `: ${row.description}`}`,
        source_type: "bill",
        source_id: row.id,
        lines: [{ account: category.code, debit: amount }, { account: "2000", credit: amount }],
      });
      if (input.account) await payBill(c, row, on);
      return `Recorded ${row.number} from ${supplier}, ${naira(amount)}`;
    },
  },
  pay_bill: {
    role: "accountant",
    run: async (c) => {
      const row = await bill(c);
      if (row.paid) refuse("That bill is already paid.");
      await payBill(c, row, date(c.input, "paid_on", "payment date"));
      return `Paid ${row.number} to ${row.supplier}, ${naira(Number(row.amount_kobo))}`;
    },
  },
  void_bill: {
    role: "accountant",
    run: async (c) => {
      const row = await bill(c);
      const reason = text(c.input, "note", "A reason");
      const entries = await c.q(
        "select id from ops.journal_entries where source_id = $1 and reverses is null order by posted_at, number",
        [row.id],
      );
      await reverse(c.q, c.user, entries.map((e) => e.id), `${row.number} voided: ${reason}`);
      await c.q("update ops.bills set voided_at = now() where id = $1", [row.id]);
      return `Voided ${row.number}: ${reason}`;
    },
  },

  import_statement: {
    role: "accountant",
    run: async ({ q, input }) => {
      const account = await bankAccount(q, input.account ?? "");
      const lines = (input.lines ?? "").split(/\r?\n/).filter((l) => l.trim());
      if (!lines.length) refuse("Paste at least one line from the statement.");
      if (lines.length > 1000) refuse("Import at most 1,000 lines at a time.");
      const rows = lines.map((line, i) => {
        const parts = line.includes("\t") ? line.split("\t") : line.split(",");
        const on = (parts[0] ?? "").trim().replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, "$3-$2-$1");
        // Amounts such as 1,250.50 contain commas, so take as much of the end as reads as one.
        const tail = line.includes("\t")
          ? (parts.at(-1) ?? "")
          : (line.match(/,\s*"?([-(+]?₦?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\)?)"?\s*$/)?.[1] ?? "");
        const amount = signedAmount(tail);
        const where = `Line ${i + 1}`;
        if (!amount) return refuse(`${where}: the amount at the end could not be read.`);
        date({ on }, "on", `date on line ${i + 1}, like 2026-12-31 or 31/12/2026`);
        const description = line.includes("\t")
          ? parts.slice(1, -1).join(" ")
          : line.slice(line.indexOf(",") + 1, line.lastIndexOf(tail));
        return { on, amount, description: description.replace(/^[\s,"]+|[\s,"]+$/g, "").slice(0, 300) };
      });
      const existing = new Set(
        (await q("select date::text as d, description, amount_kobo from ops.statement_lines where account = $1", [account]))
          .map((r) => [r.d, r.description, Number(r.amount_kobo)].join("|")),
      );
      let added = 0;
      for (const r of rows) {
        if (existing.has([r.on, r.description, r.amount].join("|"))) continue;
        const [line] = await q(
          "insert into ops.statement_lines (account, date, description, amount_kobo) values ($1,$2,$3,$4) returning id",
          [account, r.on, r.description, r.amount],
        );
        added++;
        // Match on its own only when exactly one entry fits.
        const fits = await candidates(q, account, r.amount, r.on);
        if (fits.length === 1) {
          await q("update ops.statement_lines set journal_line_id = $2 where id = $1", [line.id, fits[0].id]);
        }
      }
      return `Imported ${added} statement lines into ${account}, skipped ${rows.length - added} already there`;
    },
  },
  match: {
    role: "accountant",
    run: async ({ q, input }) => {
      const [line] = await q("select * from ops.statement_lines where id::text = $1", [input.statement_id ?? ""]);
      if (!line) refuse("That statement line was not found.");
      const fits = await candidates(q, line.account, Number(line.amount_kobo));
      const fit = fits.find((f) => String(f.id) === input.journal_line_id);
      if (!fit) return refuse("Choose an entry with the same amount.");
      await q("update ops.statement_lines set journal_line_id = $2 where id = $1", [line.id, fit.id]);
      return `Matched a bank line of ${naira(Number(line.amount_kobo))} to ${fit.number}`;
    },
  },
  unmatch: {
    role: "accountant",
    run: async ({ q, input }) => {
      await q("update ops.statement_lines set journal_line_id = null where id::text = $1", [input.statement_id ?? ""]);
      return "Undid a bank match";
    },
  },

  add_account: {
    role: "accountant",
    run: async ({ q, input }) => {
      const code = text(input, "code", "Code", 4);
      if (!/^\d{4}$/.test(code)) refuse("Use a four-digit code.");
      const name = text(input, "name", "Name", 100);
      if (!["asset", "liability", "equity", "revenue", "expense"].includes(input.type ?? "")) {
        refuse("Choose a type.");
      }
      if ((await q("select 1 from ops.accounts where code = $1", [code])).length) refuse("That code is in use.");
      const parent = input.parent ? await activeAccount(q, input.parent) : null;
      if (parent && parent.type !== input.type) refuse("The parent account must be of the same type.");
      const bank = input.is_bank === "on";
      if (bank && input.type !== "asset") refuse("A bank or cash account must be an asset.");
      await q("insert into ops.accounts (code, name, type, parent, is_bank) values ($1,$2,$3,$4,$5)", [
        code, name, input.type, parent?.code ?? null, bank,
      ]);
      return `Added account ${code} ${name}`;
    },
  },
  close_period: {
    role: "accountant",
    run: async ({ q, user, input }) => {
      const month = period(input);
      if (month >= today().slice(0, 7)) refuse("Only a month that has ended can be closed.");
      await q(
        "insert into ops.closed_periods (period, closed_by) values ($1,$2) on conflict (period) do nothing",
        [month, user.id],
      );
      return `Closed the books for ${month}`;
    },
  },
  reopen_period: {
    role: "accountant",
    run: async ({ q, input }) => {
      const month = period(input);
      const reason = text(input, "note", "A reason");
      await q("delete from ops.closed_periods where period = $1", [month]);
      return `Reopened the books for ${month}: ${reason}`;
    },
  },
  settings: {
    role: "accountant",
    run: async ({ q, input }) => {
      const percent = Number(input.vat_percent || 0);
      if (!(percent >= 0 && percent <= 50)) refuse("Enter a VAT rate between 0 and 50.");
      const kobo = (key: string) => (input[key]?.trim() ? (parseNaira(input[key]) ?? refuse("Enter a valid amount.")) : 0);
      const value = { vat_percent: percent, low_cash: kobo("low_cash"), large_entry: kobo("large_entry") };
      await q(
        "insert into ops.settings (key, value) values ('finance', $1::jsonb) on conflict (key) do update set value = excluded.value",
        [JSON.stringify(value)],
      );
      return `Changed finance settings: VAT ${percent}%, low cash ${naira(value.low_cash)}, large entry ${naira(value.large_entry)}`;
    },
  },

  ask: {
    role: "director",
    run: async ({ q, user, input }) => {
      const question = text(input, "question", "A question", 2000);
      const [entry] = await q("select id, number from ops.journal_entries where id::text = $1", [input.entry_id ?? ""]);
      if (!entry) refuse("That entry was not found.");
      await q("insert into ops.ledger_queries (entry_id, question, asked_by) values ($1,$2,$3)", [
        entry.id, question, user.id,
      ]);
      return `Asked about ${entry.number}: ${question}`;
    },
  },
  answer: {
    role: "accountant",
    run: async ({ q, user, input }) => {
      const answer = text(input, "answer", "An answer", 2000);
      const [row] = await q(
        `update ops.ledger_queries set answer = $2, answered_by = $3, answered_at = now()
         where id::text = $1 and answer is null returning id`,
        [input.query_id ?? "", answer, user.id],
      );
      if (!row) refuse("That question has already been answered.");
      return `Answered a question on the books: ${answer}`;
    },
  },
};

export const canSeeFinance = (user: User) => has(user, "accountant", "director");

export async function finance(
  database: Database,
  user: User,
  action: string,
  input: Input,
  log: (q: Query, event: string) => Promise<unknown>,
) {
  const found = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : refuse("Unknown action.");
  if (!covers(user, found.role)) refuse("Your role cannot do this.");
  return database.tx(async (q) => {
    const event = await found.run({ q, user, input });
    await log(q, event);
    return event;
  });
}

// ---------- reading the books ----------

/** Unmatched ledger lines on a bank account that a statement amount could be. */
export function candidates(q: Query, account: string, amount: number, near?: string) {
  return q(
    `select l.id, e.number, e.memo, e.date::text as date from ops.journal_lines l
     join ops.journal_entries e on e.id = l.entry_id
     where l.account = $1 and l.debit - l.credit = $2
       and not exists (select 1 from ops.statement_lines s where s.journal_line_id = l.id)
       ${near ? "and abs(e.date - $3::date) <= 7" : ""}
     order by e.date desc, l.id desc limit 50`,
    near ? [account, amount, near] : [account, amount],
  );
}

type Balance = { code: string; name: string; type: string; is_bank: boolean; debit: number; credit: number };
/** Totals per account. Positive net() means the account is on its usual side. */
async function balances(q: Query, from: string | null, to: string): Promise<Balance[]> {
  const rows = await q(
    `select a.code, a.name, a.type, a.is_bank, coalesce(sum(l.debit), 0) as debit, coalesce(sum(l.credit), 0) as credit
     from ops.accounts a left join (ops.journal_lines l join ops.journal_entries e
       on e.id = l.entry_id and e.date <= $1::date and ($2::date is null or e.date >= $2::date)) on l.account = a.code
     group by a.code order by a.code`,
    [to, from],
  );
  return rows.map((r) => ({ ...r, debit: Number(r.debit), credit: Number(r.credit) }) as Balance);
}
const net = (b: Balance) =>
  b.type === "asset" || b.type === "expense" ? b.debit - b.credit : b.credit - b.debit;
const total = (list: Balance[], pick: (b: Balance) => boolean) =>
  list.filter(pick).reduce((sum, b) => sum + net(b), 0);

/** One row per order whose signed invoice has been recorded. */
async function invoiced(q: Query, from: string | null, to: string) {
  const rows = await q(
    `select o.id, o.number, o.customer_name, o.customer_phone, d.number as invoice, d.content,
            (o.released_at at time zone 'Africa/Lagos')::date::text as date,
            (select coalesce(sum(amount_kobo), 0) from ops.payments p
              where p.order_id = o.id and p.voided_at is null) as paid
     from ops.orders o
     join lateral (select number, content from ops.documents d where d.order_id = o.id and d.kind = 'invoice'
       and d.status = 'signed' order by version desc limit 1) d on true
     where o.released_at is not null and o.status <> 'cancelled'
       and (o.released_at at time zone 'Africa/Lagos')::date <= $1::date
       and ($2::date is null or (o.released_at at time zone 'Africa/Lagos')::date >= $2::date)
     order by o.released_at`,
    [to, from],
  );
  return rows.map(({ content, paid, ...o }) => {
    const { items, total: amount } = JSON.parse(content) as { items: PricedItem[]; total: number };
    return { ...o, items, total: amount, paid: Number(paid) } as Row;
  });
}

const DAY = 86_400_000;
const daysSince = (day: string) => Math.round((Date.parse(today()) - Date.parse(day)) / DAY);

async function owing(q: Query) {
  return (await invoiced(q, null, today()))
    .filter((o) => o.total > o.paid)
    .map((o) => ({ ...o, owed: o.total - o.paid, days: daysSince(o.date) }) as Row);
}

/** Cells are text, or whole kobo when they are numbers. */
export type Report = { title: string; columns: string[]; rows: (string | number)[][]; totals?: (string | number)[] };
type Range = { from: string; to: string };

const SOURCE_NAMES: Record<string, string> = {
  payment: "Received from customers", refund: "Refunds to customers", bill_payment: "Paid to suppliers",
  manual: "Manual entries",
};

export const REPORTS: Record<string, { name: string; run: (q: Query, range: Range) => Promise<Report> }> = {
  "profit-loss": {
    name: "Profit and loss",
    run: async (q, { from, to }) => {
      const list = await balances(q, from, to);
      const section = (type: string) => list.filter((b) => b.type === type && net(b));
      const income = total(list, (b) => b.type === "revenue");
      const goods = total(list, (b) => b.code.startsWith("5"));
      const costs = total(list, (b) => b.type === "expense") - goods;
      const lines = (bs: Balance[]) => bs.map((b) => [`${b.code} ${b.name}`, net(b)]);
      return {
        title: `Profit and loss, ${from} to ${to}`,
        columns: ["", "Amount"],
        rows: [
          ...lines(section("revenue")), ["Total income", income],
          ...lines(section("expense").filter((b) => b.code.startsWith("5"))), ["Gross profit", income - goods],
          ...lines(section("expense").filter((b) => !b.code.startsWith("5"))), ["Total expenses", costs],
        ],
        totals: ["Net profit", income - goods - costs],
      };
    },
  },
  "balance-sheet": {
    name: "Balance sheet",
    run: async (q, { to }) => {
      const list = await balances(q, null, to);
      const lines = (type: string) =>
        list.filter((b) => b.type === type && net(b)).map((b) => [`${b.code} ${b.name}`, net(b)]);
      const sum = (type: string) => total(list, (b) => b.type === type);
      const profit = sum("revenue") - sum("expense");
      return {
        title: `Balance sheet at ${to}`,
        columns: ["", "Amount"],
        rows: [
          ...lines("asset"), ["Total assets", sum("asset")],
          ...lines("liability"), ["Total liabilities", sum("liability")],
          ...lines("equity"), ["Profit to date", profit], ["Total equity", sum("equity") + profit],
        ],
        totals: ["Liabilities and equity", sum("liability") + sum("equity") + profit],
      };
    },
  },
  "cash-flow": {
    name: "Cash flow",
    run: async (q, { from, to }) => {
      const rows = await q(
        `select e.source_type, sum(l.debit - l.credit) as amount from ops.journal_lines l
         join ops.journal_entries e on e.id = l.entry_id join ops.accounts a on a.code = l.account
         where a.is_bank and e.date between $1::date and $2::date group by 1 order by 1`,
        [from, to],
      );
      const [open] = await q(
        `select coalesce(sum(l.debit - l.credit), 0) as amount from ops.journal_lines l
         join ops.journal_entries e on e.id = l.entry_id join ops.accounts a on a.code = l.account
         where a.is_bank and e.date < $1::date`,
        [from],
      );
      const moved = rows.reduce((t, r) => t + Number(r.amount), 0);
      return {
        title: `Cash flow, ${from} to ${to}`,
        columns: ["", "Amount"],
        rows: [
          ["Cash and bank at the start", Number(open.amount)],
          ...rows.map((r) => [SOURCE_NAMES[r.source_type] ?? r.source_type, Number(r.amount)]),
        ],
        totals: ["Cash and bank at the end", Number(open.amount) + moved],
      };
    },
  },
  "trial-balance": {
    name: "Trial balance",
    run: async (q, { to }) => {
      const rows = (await balances(q, null, to)).filter((b) => b.debit !== b.credit);
      const side = (b: Balance) => [Math.max(b.debit - b.credit, 0), Math.max(b.credit - b.debit, 0)];
      return {
        title: `Trial balance at ${to}`,
        columns: ["Account", "Debit", "Credit"],
        rows: rows.map((b) => [`${b.code} ${b.name}`, ...side(b)]),
        totals: ["Total", ...[0, 1].map((i) => rows.reduce((t, b) => t + side(b)[i], 0))],
      };
    },
  },
  receivables: {
    name: "Customers who owe",
    run: async (q) => {
      const rows = await owing(q);
      const bucket = (d: number) => (d <= 30 ? "0 to 30 days" : d <= 60 ? "31 to 60 days" : d <= 90 ? "61 to 90 days" : "Over 90 days");
      return {
        title: `Customers who owe, ${today()}`,
        columns: ["Customer", "Order", "Invoice", "Since", "Age", "Invoiced", "Paid", "Owed"],
        rows: rows.map((o) => [o.customer_name, o.number, o.invoice, o.date, bucket(o.days), o.total, o.paid, o.owed]),
        totals: ["Total", "", "", "", "", ...["total", "paid", "owed"].map((k) => rows.reduce((t, o) => t + o[k], 0))],
      };
    },
  },
  payables: {
    name: "Bills we owe",
    run: async (q) => {
      const rows = await q(
        `select number, supplier, billed_on::text as billed, coalesce(due_on::text, '') as due, amount_kobo
         from ops.bills where paid_on is null and voided_at is null order by coalesce(due_on, billed_on)`,
      );
      return {
        title: `Bills we owe, ${today()}`,
        columns: ["Supplier", "Bill", "Dated", "Due", "Amount"],
        rows: rows.map((r) => [r.supplier, r.number, r.billed, r.due, Number(r.amount_kobo)]),
        totals: ["Total", "", "", "", rows.reduce((t, r) => t + Number(r.amount_kobo), 0)],
      };
    },
  },
  "sales-customer": {
    name: "Sales by customer",
    run: async (q, { from, to }) => {
      const groups = new Map<string, { name: string; orders: number; total: number; paid: number }>();
      for (const o of await invoiced(q, from, to)) {
        const key = `${o.customer_name.toLowerCase()}|${o.customer_phone.replace(/\D/g, "").slice(-10)}`;
        const g = groups.get(key) ?? { name: `${o.customer_name}, ${o.customer_phone}`, orders: 0, total: 0, paid: 0 };
        groups.set(key, { ...g, orders: g.orders + 1, total: g.total + o.total, paid: g.paid + o.paid });
      }
      const rows = [...groups.values()].sort((a, b) => b.total - a.total);
      return {
        title: `Sales by customer, ${from} to ${to}`,
        columns: ["Customer", "Orders", "Invoiced", "Paid"],
        rows: rows.map((g) => [g.name, String(g.orders), g.total, g.paid]),
        totals: ["Total", "", rows.reduce((t, g) => t + g.total, 0), rows.reduce((t, g) => t + g.paid, 0)],
      };
    },
  },
  "sales-product": {
    name: "Sales by product",
    run: async (q, { from, to }) => {
      const groups = new Map<string, { name: string; milli: number; total: number }>();
      for (const item of (await invoiced(q, from, to)).flatMap((o) => o.items as PricedItem[])) {
        const name = item.unit ? `${item.product} (${item.unit})` : item.product;
        const g = groups.get(name.toLowerCase()) ?? { name, milli: 0, total: 0 };
        groups.set(name.toLowerCase(), {
          name: g.name, milli: g.milli + Math.round(Number(item.quantity) * 1000), total: g.total + item.line_total,
        });
      }
      const rows = [...groups.values()].sort((a, b) => b.total - a.total);
      return {
        title: `Sales by product, ${from} to ${to}`,
        columns: ["Product", "Quantity", "Sales"],
        rows: rows.map((g) => [g.name, String(g.milli / 1000), g.total]),
        totals: ["Total", "", rows.reduce((t, g) => t + g.total, 0)],
      };
    },
  },
  vat: {
    name: "VAT",
    run: async (q, { from, to }) => {
      const rows = await q(
        `select to_char(e.date, 'YYYY-MM') as month, sum(l.credit) as charged, sum(l.debit) as settled
         from ops.journal_lines l join ops.journal_entries e on e.id = l.entry_id
         where l.account = '2200' and e.date between $1::date and $2::date group by 1 order by 1`,
        [from, to],
      );
      const sum = (key: string) => rows.reduce((t, r) => t + Number(r[key]), 0);
      return {
        title: `VAT, ${from} to ${to}`,
        columns: ["Month", "Charged on sales", "Paid or reversed"],
        rows: rows.map((r) => [r.month, Number(r.charged), Number(r.settled)]),
        totals: ["Total", sum("charged"), sum("settled")],
      };
    },
  },
};

/** The figures and warnings on the finance page, straight from the ledger. */
export async function overview(q: Query) {
  const now = today();
  const month = `${now.slice(0, 7)}-01`;
  const [all, mtd, ytd, day, settings, owed] = [
    await balances(q, null, now), await balances(q, month, now), await balances(q, `${now.slice(0, 4)}-01-01`, now),
    await balances(q, now, now), await financeSettings(q), await owing(q),
  ];
  const revenue = (list: Balance[]) => total(list, (b) => b.type === "revenue");
  const expenses = (list: Balance[]) => total(list, (b) => b.type === "expense");
  const goods = total(mtd, (b) => b.code.startsWith("5"));
  const cash = total(all, (b) => b.is_bank);
  const [unsigned] = await q(
    `select count(*)::int as n, count(*) filter (where waiting_since < now() - interval '1 day')::int as late
     from ops.orders where status = 'invoice_review'`,
  );
  const [bank] = await q("select count(*)::int as n from ops.statement_lines where journal_line_id is null");
  const [part] = await q(
    `select count(*)::int as n from ops.events e where e.action = 'payment_confirmed' and e.note like '% of %'
       and e.created_at > now() - interval '30 days'`,
  );
  const [large] = settings.large_entry
    ? await q(
        `select count(*)::int as n from (select l.entry_id from ops.journal_lines l
           join ops.journal_entries e on e.id = l.entry_id where e.posted_at > now() - interval '7 days'
           group by 1 having sum(l.debit) >= $1) x`,
        [settings.large_entry],
      )
    : [{ n: 0 }];
  const last = new Date(Date.UTC(Number(now.slice(0, 4)), Number(now.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
  const [open] = await q(
    `select exists (select 1 from ops.journal_entries where to_char(date, 'YYYY-MM') = $1)
       and not exists (select 1 from ops.closed_periods where period = $1) as due`,
    [last],
  );
  const [saved] = await q(
    "select (value->>'at')::timestamptz < now() - interval '2 days' as late from ops.settings where key = 'backup'",
  );
  const old = owed.filter((o) => o.days > 30).length;
  const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
  const alerts = [
    (!saved || saved.late) && "No backup has been saved for over 2 days. Check the office computer.",
    settings.low_cash && cash < settings.low_cash && `Cash and bank is below ${naira(settings.low_cash)}.`,
    unsigned.late && `${count(unsigned.late, "invoice has", "invoices have")} waited over a day for a signature.`,
    bank.n && `${count(bank.n, "bank line is", "bank lines are")} not matched.`,
    part.n && `${count(part.n, "payment", "payments")} in the last 30 days did not match the approved total.`,
    large.n && `${count(large.n, "entry", "entries")} this week at or above ${naira(settings.large_entry)}.`,
    old && `${count(old, "customer invoice has", "customer invoices have")} been unpaid for over 30 days.`,
    open.due && now.slice(8) >= "10" && `The books for ${last} are ready to close.`,
  ].filter(Boolean) as string[];
  const cards: [string, number | string, string][] = [
    ["Cash and bank", cash, "/staff/finance/report?name=cash-flow"],
    ["Customers owe", owed.reduce((t, o) => t + o.owed, 0), "/staff/finance/report?name=receivables"],
    ["Sales today", revenue(day), "/staff/finance/journal?account=4000"],
    ["Sales this month", revenue(mtd), "/staff/finance/report?name=sales-customer"],
    ["Sales this year", revenue(ytd), "/staff/finance/report?name=profit-loss"],
    ["Expenses this month", expenses(mtd) - goods, "/staff/finance/report?name=profit-loss"],
    ["Gross profit this month", revenue(mtd) - goods, "/staff/finance/report?name=profit-loss"],
    ["Net profit this month", revenue(mtd) - expenses(mtd), "/staff/finance/report?name=profit-loss"],
    ["Invoices to sign", String(unsigned.n), "/staff/orders?status=invoice_review"],
  ];
  return { cards, alerts };
}

/** Entries with their lines, newest first. */
export async function journal(q: Query, filter: { account?: string; source?: string; entry?: string; limit?: number } = {}) {
  return q(
    `select e.id, e.number, e.date::text as date, e.memo, e.source_type, e.source_id, e.reverses, u.name as posted_by,
            exists (select 1 from ops.journal_entries r where r.reverses = e.id) as reversed,
            (select json_agg(json_build_object('account', l.account, 'name', a.name, 'debit', l.debit, 'credit', l.credit) order by l.id)
               from ops.journal_lines l join ops.accounts a on a.code = l.account where l.entry_id = e.id) as lines,
            (select json_agg(json_build_object('id', k.id, 'question', k.question, 'answer', k.answer) order by k.asked_at)
               from ops.ledger_queries k where k.entry_id = e.id) as queries
     from ops.journal_entries e join ops.users u on u.id = e.posted_by
     where ($1::text is null or exists (select 1 from ops.journal_lines l where l.entry_id = e.id and l.account = $1))
       and ($2::text is null or e.source_id = $2) and ($3::text is null or e.id::text = $3)
     order by e.posted_at desc, e.number desc limit $4`,
    [filter.account || null, filter.source || null, filter.entry || null, filter.limit ?? 200],
  );
}

export async function chart(q: Query) {
  return (await balances(q, null, today())).map((b) => ({ ...b, balance: net(b) }));
}
