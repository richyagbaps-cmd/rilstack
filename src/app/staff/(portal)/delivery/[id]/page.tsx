import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db } from "../../../../../lib/db.ts";
import { has } from "../../../../../lib/rules.ts";
import { requireUser, visitorIp } from "../../../../../lib/session.ts";
import { scannedWaybill } from "../../../../(site)/delivery/actions.ts";

/** Opened by scanning a waybill at the store: records that the goods left, then shows the order. */
export default async function Dispatch({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ k?: string }> }) {
  const user = await requireUser();
  if (!has(user, "warehouse", "director")) notFound();
  const doc = await scannedWaybill((await params).id, (await searchParams).k ?? "");
  if (!doc) notFound();
  const database = await db();
  const [already] = await database.query("select 1 from ops.delivery_scans where document_id = $1 and stage = 'dispatched'", [doc.id]);
  if (!already) {
    await database.query(
      "insert into ops.delivery_scans (document_id, stage, name, user_id, ip, agent) values ($1,'dispatched',$2,$3,$4,$5)",
      [doc.id, user.name, user.id, await visitorIp(), ((await headers()).get("user-agent") ?? "").slice(0, 300)],
    );
  }
  redirect(`/staff/orders/${doc.order_id}`);
}
