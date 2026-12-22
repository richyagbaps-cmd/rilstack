"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { db } from "../../../lib/db.ts";
import { isThrottled, countFailure } from "../../../lib/guard.ts";
import { visitorIp } from "../../../lib/session.ts";

export type ScanResult = { error?: string; done?: string } | null;

/** The waybill behind a scanned code, if the code is real and the waybill is signed. */
export async function scannedWaybill(id: string, key: string) {
  if (!/^[0-9a-f-]{36}$/.test(id) || !/^[0-9a-f]{16}$/.test(key)) return null;
  const [doc] = await (await db()).query(
    `select d.id, d.number, d.content, d.hash, o.number as order_number, o.fulfilment, o.id as order_id from ops.documents d
     join ops.orders o on o.id = d.order_id
     where d.id = $1::uuid and d.kind = 'waybill' and d.status = 'signed' and left(d.hash, 16) = $2`,
    [id, key],
  );
  return doc ?? null;
}

/** Records that the goods arrived, with the time, the connection and the device. */
export async function recordReceived(_: ScanResult, form: FormData): Promise<ScanResult> {
  const ip = await visitorIp();
  const database = await db();
  if (await isThrottled(database, ip)) return { error: "Too many tries from this connection. Try again later." };
  const doc = await scannedWaybill(String(form.get("id") ?? ""), String(form.get("k") ?? ""));
  if (!doc) {
    await countFailure(database, ip);
    return { error: "This code is not valid." };
  }
  const name = String(form.get("name") ?? "").trim().slice(0, 100);
  if (name.length < 2) return { error: "Enter your name." };
  const [{ n }] = await database.query("select count(*)::int as n from ops.delivery_scans where document_id = $1 and stage = 'received'", [doc.id]);
  if (n >= 3) return { done: "This delivery has already been confirmed. Thank you." };
  const agent = ((await headers()).get("user-agent") ?? "").slice(0, 300);
  await database.query("insert into ops.delivery_scans (document_id, stage, name, ip, agent) values ($1,'received',$2,$3,$4)", [doc.id, name, ip, agent]);
  void (await cookies());
  revalidatePath(`/staff/orders/${doc.order_id}`);
  return { done: `Thank you, ${name}. Receipt of ${doc.number} is recorded.` };
}
