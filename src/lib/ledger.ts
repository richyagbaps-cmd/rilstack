import type { Query } from "./db.ts";
import { refuse } from "./input.ts";
import { isOffline } from "./offline.ts";
import { today, type User } from "./rules.ts";

export async function nextNumber(q: Query, name: string) {
  // Offline numbers run on their own, so they never repeat one given out online.
  const prefix = isOffline() ? `${name}-L` : name;
  const [row] = await q(
    `insert into ops.counters as c (name, value) values ($1, 1)
     on conflict (name) do update set value = c.value + 1 returning value`,
    [prefix],
  );
  return `${prefix}-${String(row.value).padStart(5, "0")}`;
}

/** Many numbers in a row at once. */
export async function nextNumbers(q: Query, name: string, count: number) {
  const [row] = await q(
    `insert into ops.counters as c (name, value) values ($1, $2)
     on conflict (name) do update set value = c.value + excluded.value returning value`,
    [name, count],
  );
  return Array.from({ length: count }, (_, i) => `${name}-${String(row.value - count + i + 1).padStart(5, "0")}`);
}

type Line = { account: string; debit?: number; credit?: number };
type Entry = {
  date: string;
  memo: string;
  source_type: string;
  source_id?: string;
  reverses?: string;
  /** Who the money went to, and how, when it left without a bill. */
  payee?: string;
  method?: string;
  reference?: string;
  lines: Line[];
};

const isClosed = async (q: Query, date: string) =>
  (await q("select 1 from ops.closed_periods where period = $1", [date.slice(0, 7)])).length > 0;

/** The date asked for, or today when that month's books are already closed. */
export async function entryDate(q: Query, date = today()) {
  return (await isClosed(q, date)) ? today() : date;
}

/** Posts one balanced entry. Posted entries are never changed; they are reversed. */
export async function post(q: Query, user: User, entry: Entry): Promise<string | null> {
  const lines = entry.lines.filter((l) => l.debit || l.credit);
  if (!lines.length) return null;
  const sum = (side: "debit" | "credit") => lines.reduce((t, l) => t + (l[side] ?? 0), 0);
  if (sum("debit") !== sum("credit")) refuse("Debits and credits must be equal.");
  if (await isClosed(q, entry.date)) refuse(`The books for ${entry.date.slice(0, 7)} are closed.`);
  const [row] = await q(
    `insert into ops.journal_entries (number, date, memo, source_type, source_id, reverses, posted_by, payee, method, reference)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
    [
      await nextNumber(q, "JNL"), entry.date, entry.memo, entry.source_type,
      entry.source_id ?? "", entry.reverses ?? null, user.id,
      entry.payee ?? "", entry.method ?? "", entry.reference ?? "",
    ],
  );
  for (const line of lines) {
    await q("insert into ops.journal_lines (entry_id, account, debit, credit) values ($1,$2,$3,$4)", [
      row.id, line.account, line.debit ?? 0, line.credit ?? 0,
    ]);
  }
  return row.id;
}

/** Cancels entries out with their mirror image, linked to the original. */
export async function reverse(q: Query, user: User, ids: string[], memo: string) {
  for (const id of ids) {
    const [entry] = await q("select * from ops.journal_entries where id::text = $1", [id]);
    if (!entry) refuse("That entry was not found.");
    if ((await q("select 1 from ops.journal_entries where reverses = $1", [id])).length) {
      refuse(`${entry.number} has already been reversed.`);
    }
    const lines = await q("select * from ops.journal_lines where entry_id = $1 order by id", [id]);
    await post(q, user, {
      date: await entryDate(q),
      memo: `${memo} (reverses ${entry.number})`,
      source_type: entry.source_type,
      source_id: entry.source_id,
      reverses: id,
      payee: entry.payee,
      method: entry.method,
      reference: entry.reference,
      lines: lines.map((l) => ({
        account: l.account,
        debit: Number(l.credit),
        credit: Number(l.debit),
      })),
    });
  }
}

export async function bankAccount(q: Query, code: string): Promise<string> {
  const [row] = await q("select code from ops.accounts where code = $1 and is_bank and active", [code]);
  return row?.code ?? refuse("Choose the bank or cash account.");
}

export type FinanceSettings = { vat_percent: number; low_cash: number; large_entry: number };
export async function financeSettings(q: Query): Promise<FinanceSettings> {
  const [row] = await q("select value from ops.settings where key = 'finance'");
  return { vat_percent: 0, low_cash: 0, large_entry: 0, ...(row?.value as object) };
}

/** Prices include VAT, so the invoice total stays exactly what the director approved. */
export async function vatWithin(q: Query, total: number): Promise<{ tax?: number; vat_percent?: number }> {
  const { vat_percent } = await financeSettings(q);
  if (!vat_percent) return {};
  return { tax: Math.round((total * vat_percent) / (100 + vat_percent)), vat_percent };
}

export const METHODS = { cash: "Cash", cheque: "Cheque", transfer: "Transfer" } as const;
/** How money was paid out. A cheque needs its number. */
export function paidBy(input: Record<string, string>) {
  const method = input.method ?? "";
  if (!Object.hasOwn(METHODS, method)) refuse("Choose how it was paid: cash, cheque or transfer.");
  const reference = (input.reference ?? "").trim().slice(0, 100);
  if (method === "cheque" && !reference) refuse("Enter the cheque number.");
  return { method, reference };
}
