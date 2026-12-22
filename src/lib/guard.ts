import type { Database } from "./db.ts";

const LIMIT = 30;

/** True when one internet address has failed too often, whichever accounts it tried. */
export async function isThrottled(database: Database, ip: string) {
  const rows = await database.query(
    "select 1 from ops.throttle where key = $1 and failures >= $2 and resets_at > now()",
    [ip, LIMIT],
  );
  return rows.length > 0;
}

export async function countFailure(database: Database, ip: string) {
  await database.query("delete from ops.throttle where resets_at <= now()");
  await database.query(
    `insert into ops.throttle (key, failures, resets_at) values ($1, 1, now() + interval '15 minutes')
     on conflict (key) do update set failures = ops.throttle.failures + 1`,
    [ip],
  );
}

/** Adds to the record of logins and account changes that the director sees. */
export const record = (
  database: Database,
  event: string,
  ip: string,
  userId?: string,
  kind: "security" | "change" | "read" = "security",
  agent = "",
) =>
  database.query("insert into ops.security_log (user_id, event, ip, kind, agent) values ($1,$2,$3,$4,$5)", [
    userId ?? null,
    event,
    ip,
    kind,
    agent.slice(0, 300),
  ]);
