"use server";

import { revalidatePath } from "next/cache";
import { aiReady, guess, recordLine, suggest, understand, type Reply, type Suggestion } from "../../lib/assistant.ts";
import { db, type Query } from "../../lib/db.ts";
import { canSeeFinance } from "../../lib/finance.ts";
import { record } from "../../lib/guard.ts";
import { Refused, refuse } from "../../lib/input.ts";
import { isOffline } from "../../lib/offline.ts";
import { sendAndUpdate } from "../../lib/send.ts";
import { requireUser, visitorIp } from "../../lib/session.ts";
import type { Result } from "./actions.ts";

export type Answer<T> = { error: string; value?: undefined } | { error?: undefined; value: T };

/** Only for the accountant and the director. */
async function open() {
  const user = await requireUser();
  if (!canSeeFinance(user)) refuse("Your role cannot do this.");
  const database = await db();
  const ip = isOffline() ? "office computer" : await visitorIp();
  const log = (query: Query, event: string) => record({ ...database, query }, event, ip, user.id, "change");
  return { user, database, log, from: { ip, agent: isOffline() ? "Rick Books" : "Assistant" } };
}
/** Sending changes is only for Rick Books. */
async function openOffline() {
  if (!isOffline()) refuse("This works only in Rick Books on the office computer.");
  return open();
}

async function answer<T>(run: () => Promise<T>): Promise<Answer<T>> {
  try {
    return { value: await run() };
  } catch (error) {
    if (error instanceof Refused) return { error: error.message };
    if ((error as { code?: string }).code === "23505") return { error: "That has already been recorded." };
    if ((error as { digest?: string }).digest?.startsWith("NEXT_")) throw error;
    console.error(error);
    return { error: "Something went wrong and nothing was saved. Please try again." };
  }
}

export async function sendAction(): Promise<Result> {
  const result = await answer(async () => {
    const { database } = await openOffline();
    const outcomes = await sendAndUpdate(database);
    const stuck = outcomes.filter((o) => o.error).length;
    const went = outcomes.length - stuck;
    return [
      went && `Sent ${went === 1 ? "1 change" : `${went} changes`}.`,
      stuck && `${stuck} could not be sent. See the list here.`,
      "This copy is up to date.",
    ].filter(Boolean).join(" ");
  });
  revalidatePath("/staff", "layout");
  return result.error ? { error: result.error } : { done: result.value };
}

export async function forgetFailed(_: Result, form: FormData): Promise<Result> {
  const result = await answer(async () => {
    const { database } = await openOffline();
    await database.query("delete from ops.offline_failed where id::text = $1", [String(form.get("id"))]);
  });
  revalidatePath("/staff", "layout");
  return result.error ? { error: result.error } : { done: "Removed from this list." };
}

export async function guessLines(ids: string[]): Promise<Answer<Suggestion[]>> {
  return answer(async () => {
    const { database } = await open();
    await guess(database.query, ids.slice(0, 8));
    return (await suggest(database.query)).filter((s) => ids.includes(s.id));
  });
}

type Outcome = { done: number; problems: string[] };

export async function recordLines(lines: { id: string; value: string; memo: string }[]): Promise<Answer<Outcome>> {
  const result = await answer(async () => {
    const { user, database, log, from } = await open();
    const outcome: Outcome = { done: 0, problems: [] };
    for (const l of lines.slice(0, 300)) {
      const one = await answer(() => recordLine(database, user, l.id, l.value, l.memo, log, from));
      if (one.error) outcome.problems.push(`${l.memo}: ${one.error}`);
      else outcome.done++;
    }
    return outcome;
  });
  revalidatePath("/staff", "layout");
  return result;
}

export async function tell(message: string): Promise<Answer<Reply>> {
  return answer(async () => {
    const { database } = await open();
    const words = message.trim().slice(0, 500);
    if (!words) return refuse("Type something first.");
    if (!(await aiReady())) return refuse(isOffline() ? "The AI is still waking up, or is not installed. Everything else on this page still works." : "The assistant is switched off on the live site. Everything else on this page still works.");
    return understand(database.query, words);
  });
}
