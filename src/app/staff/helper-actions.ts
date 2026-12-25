"use server";

import { aiReady } from "../../lib/assistant.ts";
import { db } from "../../lib/db.ts";
import { helperAnswer, type HelperReply } from "../../lib/helper.ts";
import { Refused } from "../../lib/input.ts";
import { isOffline } from "../../lib/offline.ts";
import { requireUser } from "../../lib/session.ts";

const PER_15_MINUTES = 40;

/** One question to the staff assistant. Each person may ask 40 every 15 minutes. */
export async function askHelper(message: string): Promise<{ error?: string; value?: HelperReply }> {
  const user = await requireUser();
  const words = String(message ?? "").trim().slice(0, 500);
  if (!words) return { error: "Type something first." };
  if (!(await aiReady())) return { error: "The assistant is not available right now. Please try again in a minute." };
  const database = await db();
  const key = `helper:${user.id}`;
  await database.query("delete from ops.throttle where resets_at <= now()");
  const [count] = await database.query(
    `insert into ops.throttle (key, failures, resets_at) values ($1, 1, now() + interval '15 minutes')
     on conflict (key) do update set failures = ops.throttle.failures + 1 returning failures`,
    [key],
  );
  if (count.failures > PER_15_MINUTES) return { error: "You have asked a lot in a short time. Please wait a few minutes." };
  try {
    return { value: await helperAnswer(database, user, words) };
  } catch (error) {
    if (error instanceof Refused) return { error: error.message };
    if ((error as { digest?: string }).digest?.startsWith("NEXT_")) throw error;
    console.error(error);
    return { error: isOffline() ? "The assistant is not answering. Close Rick Books and open it again." : "Something went wrong. Please try again." };
  }
}
