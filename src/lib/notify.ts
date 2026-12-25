import type { Query } from "./db.ts";
import type { Role } from "./rules.ts";

/** Kinds of alert a person can turn off. The director always gets security and late-order alerts. */
export const ALERTS = {
  order: "New orders",
  message: "Messages on orders",
  late: "Orders waiting too long",
  stock: "Low stock",
  money: "Bills and payments to approve",
  security: "Security (locked accounts, new logins)",
  digest: "Morning summary",
  recurring: "Monthly orders drafted",
} as const;
export type Alert = keyof typeof ALERTS;
export const DIRECTOR_MUST: Alert[] = ["security", "late"];

type To = { users?: string[]; roles?: Role[]; except?: string };

/** Puts an alert in each person's list, once per `dedupe` key, unless they turned that kind off. */
export async function notify(q: Query, to: To, kind: Alert, body: string, link = "", dedupe?: string) {
  await q(
    `insert into ops.notifications (user_id, kind, body, link, dedupe)
     select u.id, $3, $4, $5, $6 from ops.users u
     where u.active and (u.id = any($1::uuid[]) or u.role = any($2::text[]) or u.extra_roles && $2::text[])
       and u.id is distinct from $7::uuid
       and (not ($3 = any(u.muted)) or (u.role = 'director' and $3 = any($8::text[])))
     on conflict (user_id, dedupe) where dedupe is not null do nothing`,
    [to.users ?? [], to.roles ?? [], kind, body.slice(0, 500), link, dedupe ?? null, to.except ?? null, DIRECTOR_MUST],
  );
  pushSoon();
}

/**
 * Sends the new alerts to phones and computers once the request has finished, so nothing is sent for work that was
 * undone. Outside a web request (tests, scripts) there is nothing to send and this does nothing.
 */
function pushSoon() {
  import("next/server")
    .then(({ after }) =>
      after(async () => {
        const [{ db }, { flushPush }] = await Promise.all([import("./db.ts"), import("./push.ts")]);
        await flushPush((await db()).query);
      }),
    )
    .catch(() => {});
}

export const myAlerts = (q: Query, userId: string) =>
  q(
    `select id, kind, body, link, created_at, read_at from ops.notifications
     where user_id = $1 order by id desc limit 40`,
    [userId],
  );

export const unreadCount = async (q: Query, userId: string) =>
  Number((await q("select count(*)::int as n from ops.notifications where user_id = $1 and read_at is null", [userId]))[0].n);
