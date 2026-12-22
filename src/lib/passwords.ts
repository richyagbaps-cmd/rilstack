import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Database } from "./db.ts";

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password.normalize("NFKC"),
      salt,
      64,
      { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );

export const MIN_PASSWORD = 12;
const MAX_PASSWORD = 200;

/** Why a new password is not good enough, or null when it is. */
export function passwordProblem(password: string, about: string[] = []) {
  if (password.length < MIN_PASSWORD) return `Use a password of at least ${MIN_PASSWORD} characters.`;
  if (password.length > MAX_PASSWORD) return `Use a password of at most ${MAX_PASSWORD} characters.`;
  const plain = password.toLowerCase();
  const own = about.flatMap((text) => text.toLowerCase().split(/[^a-z0-9]+/)).filter((w) => w.length > 3);
  const guessable = ["password", "qwerty", "12345", "rickinvest", "rilstack", "letmein", "welcome", ...own];
  if (new Set(plain).size < 6 || guessable.some((word) => plain.includes(word))) {
    return "That password is too easy to guess. Use four or more unrelated words, without your name or the company's.";
  }
  return null;
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(password, salt)).toString("hex")}`;
}

async function matches(password: string, stored: string) {
  const [salt, key] = stored.split(":");
  const actual = await derive(password, Buffer.from(salt, "hex"));
  return timingSafeEqual(actual, Buffer.from(key, "hex"));
}

// Checked when the email is unknown, so the reply takes just as long.
const DECOY = `${"00".repeat(16)}:${"00".repeat(64)}`;

export const LOCKED = "Too many wrong attempts. Try again in 15 minutes.";

/**
 * Counts an attempt before it is checked, so that many guesses sent at once cannot
 * slip past the limit. The fifth locks the account for 15 minutes unless it is right.
 * Returns null when the account is already locked.
 */
export async function countAttempt(database: Database, userId: string) {
  const [row] = await database.query(
    `update ops.users set
       failed_attempts = case when locked_until is not null then 1 else failed_attempts + 1 end,
       locked_until = case when locked_until is null and failed_attempts + 1 >= 5
                      then now() + interval '15 minutes' end
     where id = $1 and (locked_until is null or locked_until <= now())
     returning locked_until is not null as locks`,
    [userId],
  );
  return row ? { locks: row.locks as boolean } : null;
}

export const clearAttempts = (database: Database, userId: string) =>
  database.query("update ops.users set failed_attempts = 0, locked_until = null where id = $1", [userId]);

type Check = { ok: true; id: string } | { ok: false; error: string; id?: string };

/**
 * Checks a password. Used to log in and to re-authenticate at the moment of signing.
 * With `more`, another step follows: earlier failures keep counting until that succeeds,
 * so knowing the password does not give unlimited guesses at the code.
 */
export async function checkPassword(
  database: Database,
  email: string,
  password: string,
  { more = false } = {},
): Promise<Check> {
  const [user] = await database.query(
    "select id, password_hash, active from ops.users where email = $1",
    [email.trim().toLowerCase()],
  );
  const attempt = user && (await countAttempt(database, user.id));
  if (user && !attempt) return { ok: false, error: LOCKED, id: user.id };
  const good = await matches(password.slice(0, MAX_PASSWORD), user?.password_hash ?? DECOY);
  if (!user || !good || !user.active) {
    if (user && attempt?.locks) await lockAlert(database, user.id);
    return { ok: false, error: "Wrong email or password.", id: user?.id };
  }
  if (more) {
    await database.query(
      `update ops.users set failed_attempts = greatest(failed_attempts - 1, 0),
         locked_until = case when $2 then null else locked_until end where id = $1`,
      [user.id, attempt!.locks],
    );
  } else {
    await clearAttempts(database, user.id);
  }
  return { ok: true, id: user.id };
}

/** True when the new password is the current one or one of the last five. */
export async function reused(database: Database, userId: string, password: string) {
  const rows = await database.query(
    `select password_hash as hash from ops.users where id = $1
     union all (select hash from ops.password_history where user_id = $1 order by changed_at desc limit 5)`,
    [userId],
  );
  for (const row of rows) if (await matches(password.slice(0, MAX_PASSWORD), row.hash)) return true;
  return false;
}

/** Keeps the old password so it cannot be chosen again, and starts the 90 days afresh. */
export async function storePassword(database: Database, userId: string, hash: string, mustChange = false) {
  await database.query(
    "insert into ops.password_history (user_id, hash) select id, password_hash from ops.users where id = $1",
    [userId],
  );
  await database.query(
    `update ops.users set password_hash = $2, must_change = $3, password_changed_at = now(),
       failed_attempts = 0, locked_until = null where id = $1`,
    [userId, hash, mustChange],
  );
}

async function lockAlert(database: Database, userId: string) {
  await database.query(
    `insert into ops.notifications (user_id, kind, body, link)
     select d.id, 'security', 'The account of ' || u.name || ' (' || u.role || ') was locked after 5 wrong passwords.', '/staff/audit'
     from ops.users u, ops.users d
     where u.id = $1 and u.role in ('director','accountant') and d.role = 'director' and d.active`,
    [userId],
  );
}
