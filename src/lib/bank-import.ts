import type { Query, Row } from "./db.ts";
import { isDate, refuse } from "./input.ts";
import { fromPage, fromRows, gridOf, headings, type Columns, type Print, type Statement } from "./pages.ts";
import { naira, today, type User } from "./rules.ts";

// A bank statement waits here as a draft until a person has looked at every line and confirmed it.

export type DraftLine = {
  on: string; description: string; amount: number; balance: number | null;
  off?: boolean; unsure?: string[]; /** The person has looked at this unclear line. */ seen?: boolean; raw?: string; edited?: boolean;
};
export type Draft = { account: string | null; opening: number | null; closing: number | null; lines: DraftLine[] };
export type Method = "excel" | "csv" | "pdf" | "picture";
type Known = { head: string[]; at: number; columns: Columns };

const signature = (row: string[] = []) => row.map((c) => c.trim().toLowerCase()).join("|");

/** How a person said this bank sets out its columns, found again by the same line of headings. */
export async function knownColumns(q: Query, account: string, rows?: string[][]): Promise<{ at: number; columns: Columns } | undefined> {
  const [row] = await q("select value from ops.settings where key = 'statement_columns'");
  const known = (row?.value as Record<string, Known> | undefined)?.[account];
  if (!known || !rows) return undefined;
  if (known.at < 0) return known;
  const at = rows.findIndex((r) => signature(r) === signature(known.head));
  return at < 0 ? undefined : { at, columns: known.columns };
}
export async function keepColumns(q: Query, account: string, known: Known) {
  await q(
    `insert into ops.settings (key, value) values ('statement_columns', $1::jsonb)
     on conflict (key) do update set value = ops.settings.value || excluded.value`,
    [JSON.stringify({ [account]: known })],
  );
}

/** Print read from a picture, as a statement. Everything in it is checked by a person. */
export function fromPicture(prints: Print[]): Statement {
  // A line can be missed at either end, and the balances beside the other lines would still agree. So the
  // first and last balance are never taken from the picture: the person types them from the paper.
  const read: Statement = { ...fromPage(prints), opening: null, closing: null, checked: false };
  if (read.lines.length) return read;
  const rows = gridOf(prints, /date|debit|credit|balance|amount|description|narration|details|particulars|withdraw|deposit/i);
  const found = headings(rows);
  const second = found ? fromRows(rows, found) : read;
  if (!second.lines.length) refuse("No bank lines could be made out. Take the picture again, flat, close and in good light, or ask the bank for Excel.");
  return { ...second, opening: null, closing: null, checked: false, lines: second.lines.map((l) => ({ ...l, unsure: ["date", "description", "amount"] })) };
}

export async function startDraft(q: Query, user: User, file: { name: string; method: Method; account: string }, read: Statement) {
  const lines: DraftLine[] = read.lines.map(({ on, description, amount, balance, unsure, raw }) => ({
    on, description, amount, balance, ...(raw && { raw }), ...(unsure?.length && { unsure }),
  }));
  if (lines.length > 5000) refuse("Bring in at most 5,000 lines at a time.");
  const [row] = await q(
    `insert into ops.statement_imports (file_name, method, account, lines, opening_kobo, closing_kobo, created_by) values ($1,$2,$3,$4::jsonb,$5,$6,$7) returning id`,
    [file.name.slice(0, 200), file.method, file.account, JSON.stringify(lines), read.opening, read.closing, user.id],
  );
  return row.id as string;
}

export async function draftRow(q: Query, id: string): Promise<Row> {
  const [row] = await q("select * from ops.statement_imports where id::text = $1 for update", [id]);
  if (!row) refuse("That statement was not found.");
  if (row.status !== "draft") refuse("This statement has already been decided.");
  return row;
}

/** Takes only what a draft may hold from what the browser sent. */
export function cleanDraft(sent: Draft, before: DraftLine[]): Draft {
  if (!Array.isArray(sent?.lines) || sent.lines.length > 5000) refuse("The lines could not be read.");
  const kobo = (n: unknown) => (Number.isSafeInteger(n) ? (n as number) : null);
  return {
    account: String(sent.account ?? ""), opening: kobo(sent.opening), closing: kobo(sent.closing),
    lines: sent.lines.map((l, i) => ({
      on: String(l.on ?? "").slice(0, 10), description: String(l.description ?? "").replace(/\s+/g, " ").trim().slice(0, 300), amount: kobo(l.amount) ?? 0, balance: kobo(l.balance),
      ...(l.off && { off: true }), ...(l.seen && { seen: true }), ...(l.edited && { edited: true }),
      // What was printed, and how clearly, is the app's own record and not the browser's to change.
      ...(before[i]?.raw && { raw: before[i].raw }), ...(before[i]?.unsure && { unsure: before[i].unsure }),
    })),
  };
}

export async function saveDraft(q: Query, id: string, sent: Draft) {
  const row = await draftRow(q, id);
  const draft = cleanDraft(sent, row.lines);
  await q("update ops.statement_imports set account = $2, lines = $3::jsonb, opening_kobo = $4, closing_kobo = $5 where id = $1", [
    row.id, draft.account || null, JSON.stringify(draft.lines), draft.opening, draft.closing,
  ]);
  return { row, draft };
}

/** What stops a draft from being confirmed, in the order a person would fix it. */
export function problem(method: Method, draft: Draft): string | null {
  const now = today();
  if (!draft.account) return "Choose which account this statement is for.";
  const used = draft.lines.filter((l) => !l.off);
  if (!used.length) return "Every line has been left out.";
  for (const [i, l] of draft.lines.entries()) {
    if (l.off) continue;
    if (!isDate(l.on)) return `Line ${i + 1} needs a date.`;
    if (l.on > now) return `Line ${i + 1} is dated ${l.on}, which has not happened yet.`;
    if (!l.amount) return `Line ${i + 1} needs an amount.`;
    if (method === "picture" && l.unsure?.length && !l.seen) return `Line ${i + 1} was not read clearly. Compare it with the picture and tick it.`;
  }
  return null;
}

/** Lines that are in the app already: the same day and amount on the same account. */
export async function twins(q: Query, account: string | null, lines: DraftLine[], besides: string): Promise<("same" | "like" | "")[]> {
  if (!account) return lines.map(() => "");
  const rows = await q("select date::text as d, description, amount_kobo from ops.statement_lines where account = $1 and import_id is distinct from $2::uuid", [account, besides]);
  const [same, like] = [new Map<string, number>(), new Map<string, number>()];
  for (const r of rows) {
    const [a, b] = [[r.d, Number(r.amount_kobo)].join("|"), [r.d, Number(r.amount_kobo), r.description].join("|")];
    like.set(a, (like.get(a) ?? 0) + 1);
    same.set(b, (same.get(b) ?? 0) + 1);
  }
  const take = (map: Map<string, number>, key: string) => {
    const n = map.get(key) ?? 0;
    map.set(key, n - 1);
    return n > 0;
  };
  return lines.map((l) => {
    const near = take(like, [l.on, l.amount].join("|"));
    return take(same, [l.on, l.amount, l.description].join("|")) ? "same" : near ? "like" : "";
  });
}

export const asLines = (draft: Draft) => draft.lines.filter((l) => !l.off).map((l) => `${l.on}\t${l.description}\t${(l.amount / 100).toFixed(2)}`).join("\n");
export const summary = (draft: Draft) => {
  const used = draft.lines.filter((l) => !l.off);
  return `${used.length} lines, ${naira(used.reduce((t, l) => t + Math.max(l.amount, 0), 0))} in and ${naira(-used.reduce((t, l) => t + Math.min(l.amount, 0), 0))} out`;
};
