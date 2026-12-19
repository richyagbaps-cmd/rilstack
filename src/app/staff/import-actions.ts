"use server";

import { revalidatePath } from "next/cache";
import { fromPicture, keepColumns, knownColumns, saveDraft, startDraft, type Draft, type Method } from "../../lib/bank-import.ts";
import { db, type Query } from "../../lib/db.ts";
import { canSeeFinance, finance } from "../../lib/finance.ts";
import { record } from "../../lib/guard.ts";
import { HEADING_WORDS, discardHistory, readHistory, saveHistory, startHistory, toSheets, type Changes } from "../../lib/history.ts";
import { confirmHistory, undoHistory } from "../../lib/history-post.ts";
import { Refused, refuse } from "../../lib/input.ts";
import { bankAccount } from "../../lib/ledger.ts";
import { isOffline, keep, state } from "../../lib/offline.ts";
import { gridOf, type Columns, type Print } from "../../lib/pages.ts";
import { covers } from "../../lib/rules.ts";
import { requireUser, visitorIp } from "../../lib/session.ts";
import { Scanned, Unmapped, readStatement } from "../../lib/statement.ts";
import type { Result } from "./actions.ts";

async function open() {
  const user = await requireUser();
  if (!canSeeFinance(user) || !covers(user, "accountant")) refuse("Your role cannot do this.");
  const database = await db();
  const ip = isOffline() ? "office computer" : await visitorIp();
  return { user, database, log: (query: Query, event: string) => record({ ...database, query }, event, ip, user.id, "change") };
}

/** What an upload leads to: a draft to review, columns to name, or a scan that the browser has to read. */
export type Uploaded = { error?: string; id?: string; scan?: boolean; rows?: string[][] };

async function attempt(run: () => Promise<Uploaded>): Promise<Uploaded> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Scanned) return { scan: true };
    if (error instanceof Refused) return { error: error.message };
    if (error instanceof Unmapped) return { rows: error.rows.map((r) => r.slice(0, 30).map((c) => c.slice(0, 80))) };
    if ((error as { digest?: string }).digest?.startsWith("NEXT_")) throw error;
    console.error(error);
    return { error: "Something went wrong and nothing was saved. Please try again." };
  }
}

// Only so many pieces of print fit on thirty pages.
function prints(value: Print[]): Print[] {
  if (!Array.isArray(value) || !value.length || value.length > 6000) refuse("The picture could not be read.");
  return value.map((p) => ({
    page: Number(p.page) || 0, down: Number(p.down) || 0, tall: Number(p.tall) || 10,
    pieces: (Array.isArray(p.pieces) ? p.pieces : []).slice(0, 80).map((x) => ({ text: String(x.text).slice(0, 300), from: Number(x.from) || 0, to: Number(x.to) || 0, sure: Number(x.sure) || 0 })),
  })).filter((p) => p.pieces.length);
}
async function fileIn(form: FormData) {
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return refuse("Choose the file first.");
  if (file.size > (isOffline() ? 10_000_000 : 4_300_000)) refuse("That file is too big. Split it, or download a shorter period.");
  return { name: file.name, data: new Uint8Array(await file.arrayBuffer()) };
}
const password = (form: FormData) => String(form.get("password") ?? "") || undefined;

// ---------- bank statements ----------

export async function uploadStatement(form: FormData): Promise<Uploaded> {
  return attempt(async () => {
    const { user, database, log } = await open();
    const { query } = database;
    const account = await bankAccount(query, String(form.get("account") ?? ""));
    const { name, data } = await fileIn(form);
    const start = String.fromCharCode(...data.slice(0, 4));
    const method: Method = start === "%PDF" ? "pdf" : start.startsWith("PK") ? "excel" : "csv";
    const said = String(form.get("columns") ?? "");
    let known: { at: number; columns: Columns } | undefined;
    if (said) {
      const sent = JSON.parse(said) as { at: number; columns: Columns; head: string[] };
      known = { at: Math.trunc(Number(sent.at)), columns: Object.fromEntries(Object.entries(sent.columns).filter(([, n]) => Number.isInteger(n) && n >= 0 && n < 60)) };
      if (!("date" in known.columns) || !("amount" in known.columns || ("in" in known.columns && "out" in known.columns))) refuse("Choose the date column, and either the amount or both money in and money out.");
    }
    const read = await readStatement(name, data, password(form), known).catch(async (error) => {
      // Perhaps a person has already explained this bank's columns.
      const before = error instanceof Unmapped ? await knownColumns(query, account, error.rows) : undefined;
      if (!before) throw error;
      return readStatement(name, data, password(form), before);
    });
    if (known) await keepColumns(query, account, { ...known, head: (JSON.parse(said).head as string[]).map(String).slice(0, 60) });
    const id = await startDraft(query, user, { name, method, account }, read);
    await log(query, `Read the bank statement ${name}, ${read.lines.length} lines, to be checked`);
    return { id };
  });
}

/** The browser has read the picture itself. Only the words come here. */
export async function pictureStatement(name: string, account: string, sent: Print[]): Promise<Uploaded> {
  return attempt(async () => {
    const { user, database, log } = await open();
    const { query } = database;
    const read = fromPicture(prints(sent));
    const id = await startDraft(query, user, { name: String(name), method: "picture", account: await bankAccount(query, String(account)) }, read);
    await log(query, `Read a picture of a bank statement, ${name}, ${read.lines.length} lines, to be checked`);
    return { id };
  });
}

export async function keepDraft(id: string, draft: Draft): Promise<Uploaded> {
  const result = await attempt(async () => {
    const { database } = await open();
    await database.tx((q) => saveDraft(q, id, draft));
    return { id };
  });
  revalidatePath("/staff/finance", "layout");
  return result;
}

export async function decideDraft(id: string, action: "confirm_statement" | "discard_statement", draft?: Draft): Promise<Uploaded & { done?: string }> {
  let done = "";
  const result = await attempt(async () => {
    const { user, database, log } = await open();
    done = await finance(database, user, action === "confirm_statement" ? action : "discard_statement", { import_id: id, draft: JSON.stringify(draft ?? null) }, log);
    if (isOffline() && action === "confirm_statement" && draft) {
      // The assistant compares the bank's closing balance with the books.
      const saved = (await state<Record<string, object>>(database.query, "statements")) ?? {};
      const days = draft.lines.filter((l) => !l.off).map((l) => l.on).sort();
      saved[draft.account!] = { from: days[0], to: days.at(-1), opening: draft.opening, closing: draft.closing };
      await keep(database.query, "statements", saved);
    }
    return { id };
  });
  revalidatePath("/staff", "layout");
  return { ...result, done };
}

// ---------- old records ----------

async function openRecords() {
  if (isOffline()) refuse("Bring in old records on the live site, not in the offline copy.");
  return open();
}

export async function uploadHistory(form: FormData): Promise<Uploaded> {
  return attempt(async () => {
    const { user, database, log } = await openRecords();
    const { name, data } = await fileIn(form);
    const id = await startHistory(database.query, user, name, await readHistory(data, password(form)));
    await log(database.query, `Read old records from ${name}, to be checked`);
    return { id };
  });
}

export async function pictureHistory(name: string, sent: Print[]): Promise<Uploaded> {
  return attempt(async () => {
    const { user, database, log } = await openRecords();
    const id = await startHistory(database.query, user, String(name), toSheets([{ name: "", rows: gridOf(prints(sent), HEADING_WORDS) }]));
    await log(database.query, `Read old records from a picture, ${name}, to be checked`);
    return { id };
  });
}

export async function keepHistory(id: string, changes: Changes): Promise<Uploaded> {
  const result = await attempt(async () => {
    const { database } = await openRecords();
    if (!Array.isArray(changes?.edits) || changes.edits.length > 20_000) refuse("Those changes could not be read.");
    await saveHistory(database, id, changes);
    return { id };
  });
  revalidatePath("/staff/finance/import", "layout");
  return result;
}

/** Confirm, discard or undo. Each is one transaction: all of it happens or none of it. */
export async function decideHistory(_: Result, form: FormData): Promise<Result> {
  const [id, action, note] = ["import_id", "action", "note"].map((k) => String(form.get(k) ?? ""));
  let done = "";
  const result = await attempt(async () => {
    const { user, database, log } = await openRecords();
    if (action === "confirm") done = await confirmHistory(database, user, id, log);
    else if (action === "undo") done = await undoHistory(database, user, id, note.trim() || refuse("Say why it is being undone."), log);
    else {
      await database.tx(async (q) => {
        done = await discardHistory(q, id);
        await log(q, done);
      });
    }
    return {};
  });
  revalidatePath("/staff", "layout");
  return result.error ? { error: result.error } : { done: `${done}.` };
}
