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

export const MIN_PASSWORD = 10;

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

/**
 * Checks a password, locking the account for 15 minutes after 5 wrong tries.
 * Used both to log in and to re-authenticate at the moment of signing.
 */
export async function checkPassword(
  database: Database,
  email: string,
  password: string,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const [user] = await database.query(
    "select id, password_hash, active, locked_until from ops.users where email = $1",
    [email.trim().toLowerCase()],
  );
  if (user?.locked_until && new Date(user.locked_until) > new Date()) {
    return { ok: false, error: "Too many wrong passwords. Try again in 15 minutes." };
  }
  const good = await matches(password.slice(0, 200), user?.password_hash ?? DECOY);
  if (user && good && user.active) {
    await database.query(
      "update ops.users set failed_attempts = 0, locked_until = null where id = $1",
      [user.id],
    );
    return { ok: true, id: user.id };
  }
  if (user) {
    await database.query(
      `update ops.users set
         locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' end,
         failed_attempts = case when failed_attempts + 1 >= 5 then 0 else failed_attempts + 1 end
       where id = $1`,
      [user.id],
    );
  }
  return { ok: false, error: "Wrong email or password." };
}
