import webpush from "web-push";
import type { Query } from "./db.ts";
import { ALERTS, type Alert } from "./notify.ts";

/** The public half of the key pair. Browsers need it to sign up a device for alerts. */
export const pushKey = () => process.env.VAPID_PUBLIC_KEY ?? "";

/**
 * Sends every alert not yet sent to the devices of the people it is for. Each alert is claimed once, so two
 * requests at the same moment never send it twice. A device that has gone away is forgotten.
 */
export async function flushPush(q: Query) {
  const [pub, priv] = [process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY];
  if (!pub || !priv) return;
  const alerts = await q(
    `update ops.notifications set pushed_at = now()
     where pushed_at is null and created_at > now() - interval '15 minutes' returning user_id, kind, body, link`,
  );
  if (!alerts.length) return;
  const devices = await q("select * from ops.push_subscriptions where user_id = any($1::uuid[])", [[...new Set(alerts.map((a) => a.user_id))]]);
  if (!devices.length) return;
  webpush.setVapidDetails("https://rilstack.xyz", pub, priv);
  await Promise.all(
    alerts.flatMap((a) =>
      devices.filter((d) => d.user_id === a.user_id).map(async (d) => {
        const payload = JSON.stringify({ title: ALERTS[a.kind as Alert] ?? "Rick Staff", body: a.body, link: a.link || "/staff/alerts", tag: a.kind });
        try {
          await webpush.sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, payload, {
            TTL: 24 * 3600,
            urgency: a.kind === "order" ? "high" : "normal",
          });
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await q("delete from ops.push_subscriptions where endpoint = $1", [d.endpoint]);
        }
      }),
    ),
  );
}
