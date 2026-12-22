import type { Database, Query, Row } from "./db.ts";
import { asLines, draftRow, problem, saveDraft, summary, type Draft, type Method } from "./bank-import.ts";
import { date, optional, refuse, text, type Input } from "./input.ts";
import { COMMISSION_ACTIONS, commissionEntries, commissionOwed, payoutList } from "./commission.ts";
import { bankAccount, financeSettings, nextNumber, paidBy, post, reverse } from "./ledger.ts";
import { address, reach, readPivot } from "./pivot.ts";
import { billBlock } from "./more.ts";
import { notify } from "./notify.ts";
import { covers, has, naira, parseNaira, today, type PricedItem, type User } from "./rules.ts";

// ---------- what the accountant and director can do ----------

type Context = { q: Query; user: User; input: Input };
/** Each returns a line for the audit log. */
type Action = { role: "accountant" | "director" | "reader"; run: (c: Context) => Promise<string> };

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
  const { method, reference } = paidBy(input);
  if (paidOn > today()) refuse("The payment date cannot be in the future.");
  const amount = Number(row.amount_kobo);
  await post(q, user, {
    date: paidOn,
    memo: `Paid ${row.supplier}, ${row.number}`,
    source_type: "bill_payment",
    source_id: row.id,
    payee: row.supplier,
    method,
    reference,
    lines: [{ account: "2000", debit: amount }, { account, credit: amount }],
  });
  await q("update ops.bills set paid_on = $2, method = $3, reference = $4, paid_from = $5 where id = $1", [
    row.id, paidOn, method, reference, account,
  ]);
}

const ACTIONS: Record<string, Action> = {
  ...COMMISSION_ACTIONS,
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
      const how = input.method ? paidBy(input) : {};
      await post(q, user, { date: on, memo, source_type: "manual", payee: optional(input, "payee", 300), ...how, lines });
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
      const block = await billBlock(q, row);
      if (input.account && !block) await payBill(c, row, on);
      if (block) {
        await notify(q, { roles: ["director"] }, "money", `${row.number} from ${supplier}, ${naira(amount)}, is waiting for approval before it is paid.`, "/staff/finance/bills");
      }
      return `Recorded ${row.number} from ${supplier}, ${naira(amount)}${block && input.account ? ". Not paid yet: it needs approval first" : ""}`;
    },
  },
  pay_bill: {
    role: "accountant",
    run: async (c) => {
      const row = await bill(c);
      if (row.paid) refuse("That bill is already paid.");
      const block = await billBlock(c.q, row);
      if (block) refuse(block);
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
      if (lines.length > 5000) refuse("Import at most 5,000 lines at a time.");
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
      // The same line can truly happen twice in a day, so count them instead of looking for one.
      const existing = new Map<string, number>();
      for (const r of await q("select date::text as d, description, amount_kobo from ops.statement_lines where account = $1", [account])) {
        const key = [r.d, r.description, Number(r.amount_kobo)].join("|");
        existing.set(key, (existing.get(key) ?? 0) + 1);
      }
      let added = 0;
      for (const r of rows) {
        const key = [r.on, r.description, r.amount].join("|");
        const already = existing.get(key) ?? 0;
        if (already) {
          existing.set(key, already - 1);
          continue;
        }
        const [line] = await q(
          "insert into ops.statement_lines (account, date, description, amount_kobo, import_id) values ($1,$2,$3,$4,$5) returning id",
          [account, r.on, r.description, r.amount, input.import_id || null],
        );
        added++;
        // Match on its own only when exactly one entry fits.
        const near = await candidates(q, account, r.amount, r.on);
        // A cheque or transfer number on the bank's line settles it when several amounts are alike.
        const words = r.description.toLowerCase();
        const named = near.filter((f) => f.reference.length >= 4 && words.includes(f.reference.toLowerCase()));
        const fits = named.length === 1 ? named : near;
        if (fits.length === 1) {
          await q("update ops.statement_lines set journal_line_id = $2 where id = $1", [line.id, fits[0].id]);
        }
      }
      return `Imported ${added} statement lines into ${account}, skipped ${rows.length - added} already there`;
    },
  },
  /** A draft becomes real bank lines, each one linked to the statement it came from. */
  confirm_statement: {
    role: "accountant",
    run: async (c) => {
      const { row, draft } = await saveDraft(c.q, c.input.import_id ?? "", JSON.parse(c.input.draft ?? "null") as Draft);
      const wrong = problem(row.method as Method, draft);
      if (wrong) refuse(wrong);
      const done = await ACTIONS.import_statement.run({ ...c, input: { account: draft.account!, lines: asLines(draft), import_id: row.id } });
      await c.q("update ops.statement_imports set status = 'confirmed', decided_at = now() where id = $1", [row.id]);
      return `${done}, from ${row.file_name} (${summary(draft)})`;
    },
  },
  discard_statement: {
    role: "accountant",
    run: async ({ q, input }) => {
      const row = await draftRow(q, input.import_id ?? "");
      await q("update ops.statement_imports set status = 'discarded', decided_at = now() where id = $1", [row.id]);
      return `Discarded the statement ${row.file_name}`;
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
  /** Records what a bank line was for, as a new entry already matched to it. */
  explain: {
    role: "accountant",
    run: async (c) => {
      const { q, user, input } = c;
      const [line] = await q(
        "select *, date::text as day from ops.statement_lines where id::text = $1 for update", [input.statement_id ?? ""],
      );
      if (!line) refuse("That statement line was not found.");
      if (line.journal_line_id) refuse("That bank line has already been recorded.");
      const signed = Number(line.amount_kobo);
      const amount = Math.abs(signed);
      let what = "";
      if (input.bill_id) {
        const row = await bill(c);
        if (row.paid) refuse("That bill is already paid.");
        if (signed !== -Number(row.amount_kobo)) refuse("Choose a bill with the same amount.");
        await payBill({ ...c, input: { ...input, method: input.method || "transfer", account: line.account } }, row, line.day);
        what = `payment of ${row.number}`;
      } else {
        const account = await activeAccount(q, input.account ?? "");
        if (account.code === line.account) refuse("Choose a different account from the bank itself.");
        await post(q, user, {
          date: line.day,
          memo: text(input, "memo", "A description"),
          source_type: "manual",
          payee: optional(input, "payee", 300),
          lines: signed > 0
            ? [{ account: line.account, debit: amount }, { account: account.code, credit: amount }]
            : [{ account: account.code, debit: amount }, { account: line.account, credit: amount }],
        });
        what = `${account.code} ${account.name}`;
      }
      const [made] = await q(
        `select l.id from ops.journal_lines l where l.account = $1 and l.debit - l.credit = $2 order by l.id desc limit 1`,
        [line.account, signed],
      );
      await q("update ops.statement_lines set journal_line_id = $2 where id = $1", [line.id, made.id]);
      return `Recorded a bank line of ${naira(signed)} on ${line.day} as ${what}`;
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

  // Anyone who can open the reports can keep one. What is saved is a question, never the answer.
  save_report: {
    role: "reader",
    run: async ({ q, user, input }) => {
      const name = text(input, "name", "A name", 100);
      const found = readPivot(Object.fromEntries(new URLSearchParams((input.address ?? "").slice(0, 4000))));
      await q("insert into ops.saved_reports (name, owner, shared, address) values ($1,$2,$3,$4)", [name, user.id, input.shared === "on", address(found)]);
      return `Saved the report ${name}`;
    },
  },
  delete_report: {
    role: "reader",
    run: async ({ q, user, input }) => {
      const [row] = await q("delete from ops.saved_reports where id::text = $1 and owner = $2 returning name", [input.report_id ?? "", user.id]);
      if (!row) refuse("You can only delete a report you saved.");
      return `Deleted the saved report ${row.name}`;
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
  if (found.role === "reader" ? !reach(user, "sales") : !covers(user, found.role)) refuse("Your role cannot do this.");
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
    `select l.id, e.number, e.memo, e.reference, e.date::text as date from ops.journal_lines l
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
            o.sold_on::text as date,
            (select coalesce(sum(amount_kobo), 0) from ops.payments p
              where p.order_id = o.id and p.voided_at is null) as paid
     from ops.orders o
     join lateral (select number, content from ops.documents d where d.order_id = o.id and d.kind = 'invoice'
       and d.status = 'signed' order by version desc limit 1) d on true
     where o.sold_on <= $1::date and o.status <> 'cancelled' and ($2::date is null or o.sold_on >= $2::date)
     order by o.sold_on, o.number`,
    [to, from],
  );
  return rows.map(({ content, paid, ...o }) => {
    const { items, total: amount } = JSON.parse(content) as { items: PricedItem[]; total: number };
    return { ...o, items, total: amount, paid: Number(paid) } as Row;
  });
}

const DAY = 86_400_000;
const daysSince = (day: string) => Math.round((Date.parse(today()) - Date.parse(day)) / DAY);

export async function owing(q: Query) {
  return (await invoiced(q, null, today()))
    .filter((o) => o.total > o.paid)
    .map((o) => ({ ...o, owed: o.total - o.paid, days: daysSince(o.date) }) as Row);
}

/** Cells are text, or whole kobo when they are numbers. */
export type Report = { title: string; columns: string[]; rows: (string | number)[][]; totals?: (string | number)[] };
/** `who` is the customer, supplier or person a statement is for. */
type Range = { from: string; to: string; who?: string };
export type Who = "customer" | "supplier" | "seller";

const SOURCE_NAMES: Record<string, string> = {
  payment: "Received from customers", refund: "Refunds to customers", bill_payment: "Paid to suppliers",
  manual: "Manual entries", commission_payment: "Commission paid", opening: "Opening balances",
};

/** A running account with one customer or supplier. */
function ledgerOf(title: string, moves: Row[], from: string, to: string, [charged, paid, owed]: string[]): Report {
  let balance = 0;
  const rows: (string | number)[][] = [];
  for (const m of moves) {
    if (m.day > to) continue;
    const [plus, less] = [Number(m.charged), Number(m.paid)];
    if (m.day >= from && !rows.length) rows.push([from, "Brought forward", "", "", balance]);
    balance += plus - less;
    if (m.day >= from) rows.push([m.day, m.what, plus || "", less || "", balance]);
  }
  return { title: `${title}, ${from} to ${to}`, columns: ["Date", "What", charged, paid, owed], rows, totals: ["Balance", "", "", "", balance] };
}

/** Names to choose from for the reports that are about one customer, supplier or person. */
export const whoList = async (q: Query, who: Who): Promise<[string, string][]> =>
  (
    await q(
      who === "customer" ? "select distinct customer_name as id, customer_name as name from ops.orders order by 1"
      : who === "supplier" ? "select distinct supplier as id, supplier as name from ops.bills order by 1"
      : "select distinct u.id::text as id, u.name from ops.users u join ops.commission_entries c on c.user_id = u.id order by 2",
    )
  ).map((r) => [r.id, r.name]);

/** Where each bank account stands on a day: our balance, what the bank has not seen yet, and what the bank last said. */
async function positions(q: Query, to: string) {
  const rows = await q(
    `select a.code, a.name,
       coalesce((select sum(l.debit - l.credit) from ops.journal_lines l join ops.journal_entries e on e.id = l.entry_id
         where l.account = a.code and e.date <= $1::date), 0) as books,
       coalesce((select sum(l.credit) from ops.journal_lines l join ops.journal_entries e on e.id = l.entry_id
         where l.account = a.code and e.date <= $1::date and ${OPEN}), 0) as going,
       coalesce((select sum(l.debit) from ops.journal_lines l join ops.journal_entries e on e.id = l.entry_id
         where l.account = a.code and e.date <= $1::date and ${OPEN}), 0) as coming,
       coalesce((select sum(s.amount_kobo) from ops.statement_lines s where s.account = a.code and s.date <= $1::date and s.journal_line_id is null), 0) as unknown,
       (select closing_kobo from ops.statement_imports i where i.account = a.code and i.status = 'confirmed' and i.closing_kobo is not null
         and (select max(s.date) from ops.statement_lines s where s.import_id = i.id) <= $1::date
         order by (select max(s.date) from ops.statement_lines s where s.import_id = i.id) desc, i.decided_at desc limit 1) as bank
     from ops.accounts a where a.is_bank and a.active order by a.code`,
    [to],
  );
  return rows.map((r) => ({ ...r, books: Number(r.books), going: Number(r.going), coming: Number(r.coming), unknown: Number(r.unknown), bank: r.bank === null ? null : Number(r.bank) }) as Row);
}
/** Not on any bank statement, and not cancelled out by its own reversal. */
const OPEN = `not exists (select 1 from ops.statement_lines s where s.journal_line_id = l.id) and e.reverses is null and e.source_type <> 'opening'
  and not exists (select 1 from ops.journal_entries r where r.reverses = e.id)
  and not exists (select 1 from ops.bills b where e.source_type = 'bill_payment' and b.id::text = e.source_id and b.cleared_on is not null)`;

export const REPORTS: Record<string, { name: string; who?: Who; run: (q: Query, range: Range) => Promise<Report> }> = {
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
  "cash-position": {
    name: "Cash position",
    run: async (q, { to }) => {
      const rows = await positions(q, to);
      return {
        title: `Cash position at ${to}`,
        columns: ["Account", "In our books", "Cheques and payments the bank has not cleared", "Last bank balance"],
        rows: rows.map((r) => [r.name, r.books, r.code === "1000" ? "" : r.going, r.bank ?? ""]),
        totals: ["Total", rows.reduce((t, r) => t + r.books, 0), rows.reduce((t, r) => t + (r.code === "1000" ? 0 : r.going), 0), ""],
      };
    },
  },
  reconciliation: {
    name: "Bank reconciliation",
    run: async (q, { to }) => {
      const rows = (await positions(q, to)).filter((r) => r.code !== "1000");
      return {
        title: `Bank reconciliation at ${to}`,
        columns: ["", "Amount"],
        rows: rows.flatMap((r) => {
          const expected = r.books + r.going - r.coming + r.unknown;
          return [
            [`${r.name}, balance in our books`, r.books], ["Add money out that the bank has not shown yet", r.going],
            ["Less money in that the bank has not shown yet", -r.coming], ["Add bank lines that are not in our books", r.unknown],
            ["Total the bank should show", expected], ["Last balance on an imported statement", r.bank ?? "No statement yet"],
            ...(r.bank === null ? [] : [["Difference still to explain", r.bank - expected]]),
          ];
        }),
      };
    },
  },
  cheques: {
    name: "Cheque register",
    run: async (q, { from, to }) => {
      const rows = await q(
        `select m.day::text as day, m.reference, m.payee, m.account_name, m.amount, m.number,
                exists (select 1 from ops.journal_entries r where r.reverses = m.entry_id) as undone,
                coalesce((select min(s.date)::text from ops.statement_lines s join ops.journal_lines l on l.id = s.journal_line_id where l.entry_id = m.entry_id),
                  (select cleared_on::text from ops.bills b where b.id::text = m.source_id)) as cleared
         from ops.money_facts m where m.method = 'cheque' and not m.reversal and m.day between $1::date and $2::date order by m.day, m.number`,
        [from, to],
      );
      const out = rows.filter((r) => !r.undone);
      const add = (list: Row[]) => list.reduce((t, r) => t + Number(r.amount), 0);
      return {
        title: `Cheque register, ${from} to ${to}`,
        columns: ["Date", "Cheque", "To or from", "Account", "Status", "Amount"],
        rows: [
          ...rows.map((r) => [r.day, r.reference, r.payee, r.account_name, r.undone ? "Cancelled" : r.cleared ? `Cleared ${r.cleared}` : "Issued, not cleared", Number(r.amount)]),
          ["Total not cleared", "", "", "", "", add(out.filter((r) => !r.cleared))],
        ],
        totals: ["Total", "", "", "", "", add(out)],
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
        columns: ["Supplier", "Bill", "Dated", "Due", "Status", "Amount"],
        rows: rows.map((r) => {
          const late = r.due ? daysSince(r.due) : 0;
          return [r.supplier, r.number, r.billed, r.due, late > 0 ? `${late === 1 ? "1 day" : `${late} days`} overdue` : "Not overdue", Number(r.amount_kobo)];
        }),
        totals: ["Total", "", "", "", "", rows.reduce((t, r) => t + Number(r.amount_kobo), 0)],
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
  "customer-statement": {
    name: "Statement for a customer", who: "customer",
    run: async (q, { from, to, who = "" }) => {
      const moves = await q(
        `select o.sold_on::text as day, 'Invoice ' || d.number || ' for ' || o.number as what, (d.content::jsonb->>'total')::bigint as charged, 0::bigint as paid
         from ops.orders o join lateral (select * from ops.documents d where d.order_id = o.id and d.kind = 'invoice' and d.status = 'signed' order by version desc limit 1) d on true
         where o.customer_name = $1 and o.sold_on is not null and o.status <> 'cancelled'
         union all
         select p.paid_on::text, 'Payment by ' || p.method || case when p.reference <> '' then ', ref ' || p.reference else '' end || ' for ' || o.number, 0, p.amount_kobo
         from ops.payments p join ops.orders o on o.id = p.order_id where o.customer_name = $1 and p.voided_at is null and (o.import_id is null or o.status <> 'cancelled')
         union all
         select r.paid_on::text, 'Refund for ' || o.number, r.amount_kobo, 0 from ops.refunds r join ops.orders o on o.id = r.order_id where o.customer_name = $1
         order by 1, 2`,
        [who],
      );
      return ledgerOf(`Statement for ${who || "a customer"}`, moves, from, to, ["Charged", "Paid", "Owed to us"]);
    },
  },
  "supplier-statement": {
    name: "Statement for a supplier", who: "supplier",
    run: async (q, { from, to, who = "" }) => {
      const moves = await q(
        `select billed_on::text as day, 'Bill ' || number || case when description <> '' then ', ' || description else '' end as what, amount_kobo as charged, 0::bigint as paid
         from ops.bills where supplier = $1 and voided_at is null
         union all
         select paid_on::text, 'Payment of ' || number || case when method <> '' then ' by ' || method else '' end || case when reference <> '' then ', ref ' || reference else '' end, 0, amount_kobo
         from ops.bills where supplier = $1 and voided_at is null and paid_on is not null order by 1, 2`,
        [who],
      );
      return ledgerOf(`Statement for ${who || "a supplier"}`, moves, from, to, ["Billed", "Paid", "We owe"]);
    },
  },
  "commission-owed": {
    name: "Commission owed",
    run: async (q, { to }) => {
      const year = Number(to.slice(0, 4));
      const rows = await commissionOwed(q, year);
      const keys = ["base", "before", "accrued", "reversed", "paid", "waiting", "owed"] as const;
      return {
        title: `Commission owed for ${year}`,
        columns: ["Person", "Sales", "Value of sales", "From before", "Earned", "Taken back", "Paid", "Approved, not paid yet", "Owed now"],
        rows: rows.map((r) => [r.name, String(r.sales), ...keys.map((k) => r[k])]),
        totals: ["Total", String(rows.reduce((t, r) => t + r.sales, 0)), ...keys.map((k) => rows.reduce((t, r) => t + r[k], 0))],
      };
    },
  },
  "commission-paid": {
    name: "Commission paid",
    run: async (q, { from, to }) => {
      const rows = (await payoutList(q)).filter((p) => p.status === "paid" && p.paid >= from && p.paid <= to);
      const add = (pick: (p: Row) => number) => rows.reduce((t, p) => t + pick(p), 0);
      const [gross, tax] = [(p: Row) => Number(p.amount_kobo), (p: Row) => Number(p.withheld_kobo)];
      return {
        title: `Commission paid, ${from} to ${to}`,
        columns: ["Person", "Payout", "For year", "Paid on", "How", "Entry", "Commission", "Tax withheld", "Paid out"],
        rows: rows.map((p) => [p.person, p.number, String(p.year), p.paid, [p.method, p.reference].filter(Boolean).join(" "), p.entry, gross(p), tax(p), gross(p) - tax(p)]),
        totals: ["Total", "", "", "", "", "", add(gross), add(tax), add((p) => gross(p) - tax(p))],
      };
    },
  },
  "commission-statement": {
    name: "Commission statement for a person", who: "seller",
    run: async (q, { from, to, who = "" }) => {
      const [person] = await q("select id, name from ops.users where id::text = $1", [who]);
      const rows = (await commissionEntries(q, person?.id ?? "nobody")).filter((r) => r.day >= from && r.day <= to);
      return {
        title: `Commission statement${person ? ` for ${person.name}` : ""}, ${from} to ${to}`,
        columns: ["Date", "Order", "Invoice", "Customer", "Status", "Sale", "Rate", "Commission"],
        rows: rows.map((r) => [r.day, r.order_number, r.invoice, r.customer_name, r.payout ? `${r.state}, ${r.payout}` : r.state, r.base, `${Number((r.rate * 100).toFixed(3))}%`, r.amount]),
        totals: ["Total", "", "", "", "", rows.reduce((t, r) => t + r.base, 0), "", rows.reduce((t, r) => t + r.amount, 0)],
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
    ["Commission we owe", (await commissionOwed(q)).reduce((t, p) => t + p.owed, 0), "/staff/commission"],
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
