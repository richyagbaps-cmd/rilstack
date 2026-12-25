"use server";

import { db } from "../../lib/db.ts";
import { flushPush } from "../../lib/push.ts";
import { requireUser, visitorAgent, visitorIp } from "../../lib/session.ts";

type Device = { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
const ok = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;

/** Keeps this device so alerts reach it, for the person logged in on it. */
export async function savePush(device: Device): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const { endpoint, keys } = device ?? {};
  if (!ok(endpoint, 1000) || !endpoint.startsWith("https://") || !ok(keys?.p256dh, 200) || !ok(keys?.auth, 100)) return { ok: false };
  const { query } = await db();
  // A device belongs to whoever turned alerts on last, so a shared computer never shows someone else's.
  await query(
    `insert into ops.push_subscriptions (endpoint, user_id, p256dh, auth, agent) values ($1,$2,$3,$4,$5)
     on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, agent = excluded.agent`,
    [endpoint, user.id, keys!.p256dh, keys!.auth, ((await visitorAgent()) ?? "").slice(0, 300)],
  );
  await query("insert into ops.security_log (user_id, event, ip) values ($1, 'Turned on alerts on a device', $2)", [user.id, await visitorIp()]);
  return { ok: true };
}

/** Stops alerts to this device. */
export async function removePush(endpoint: string): Promise<{ ok: boolean }> {
  const user = await requireUser();
  if (!ok(endpoint, 1000)) return { ok: false };
  await (await db()).query("delete from ops.push_subscriptions where endpoint = $1 and user_id = $2", [endpoint, user.id]);
  return { ok: true };
}

/** Sends a test alert to the person's own devices. */
export async function testPush(): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const { query } = await db();
  await query("insert into ops.notifications (user_id, kind, body, link) values ($1, 'order', 'Alerts are working on this device.', '/staff/alerts')", [user.id]);
  await flushPush(query);
  return { ok: true };
}
