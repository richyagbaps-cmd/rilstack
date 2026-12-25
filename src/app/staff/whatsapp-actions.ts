"use server";

import { db } from "../../lib/db.ts";
import { requireUser } from "../../lib/session.ts";
import { act } from "../../lib/workflow.ts";

/** Notes in the order's history that a copy was sent to the company WhatsApp. */
export async function markWhatsAppSent(orderId: string) {
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return;
  await act(await db(), user, orderId, "whatsapp_sent", {});
}
