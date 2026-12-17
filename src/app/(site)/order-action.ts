"use server";

import { revalidatePath } from "next/cache";
import { db } from "../../lib/db.ts";
import { Refused } from "../../lib/input.ts";
import { visitorIp } from "../../lib/session.ts";
import { createWebOrder } from "../../lib/workflow.ts";

export type Placed = { error?: string; number?: string; total?: number } | null;

const MOST = { one: 6, everyone: 120 };

/** Takes an order from the website. Nothing is final until a member of staff confirms it. */
export async function placeWebOrder(_: Placed, form: FormData): Promise<Placed> {
  const input = Object.fromEntries([...form].map(([key, value]) => [key, typeof value === "string" ? value : ""]));
  // People never see this box. Programs that fill in every form do.
  if (input.company_fax) return { error: "Your order could not be sent. Please call us." };
  try {
    const database = await db();
    await database.query("delete from ops.throttle where resets_at <= now()");
    for (const [key, most] of [[`order:${await visitorIp()}`, MOST.one], ["order:everyone", MOST.everyone]] as const) {
      const [count] = await database.query(
        `insert into ops.throttle (key, failures, resets_at) values ($1, 1, now() + interval '15 minutes')
         on conflict (key) do update set failures = ops.throttle.failures + 1 returning failures`,
        [key],
      );
      if (count.failures > most) return { error: "Too many orders at once. Please wait 15 minutes, or call us." };
    }
    const { number, total } = await createWebOrder(database, input);
    revalidatePath("/staff", "layout");
    return { number, total };
  } catch (error) {
    if (error instanceof Refused) return { error: error.message };
    console.error(error);
    return { error: "Something went wrong and your order was not sent. Please call us." };
  }
}
