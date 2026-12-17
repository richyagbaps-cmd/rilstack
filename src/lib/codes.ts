import { createHash, createHmac, randomBytes } from "node:crypto";
import type { Database } from "./db.ts";
import { LOCKED, clearAttempts, countAttempt } from "./passwords.ts";

// Six-digit codes from an authenticator app (RFC 6238: SHA-1, 30 seconds).
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP = 30_000;

function base32(bytes: Buffer) {
  let bits = "";
  for (const byte of bytes) bits += byte.toString(2).padStart(8, "0");
  return (bits.match(/.{1,5}/g) ?? []).map((b) => ALPHABET[parseInt(b.padEnd(5, "0"), 2)]).join("");
}

function unbase32(text: string) {
  const bits = [...text].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, "0")).join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
}

export function codeAt(secret: string, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", unbase32(secret)).update(counter).digest();
  const number = mac.readUInt32BE(mac[19] & 15) & 0x7fffffff;
  return String(number % 1_000_000).padStart(6, "0");
}

export const currentStep = () => Math.floor(Date.now() / STEP);

/** The time step a code belongs to, allowing for a clock up to 30 seconds out. */
function stepOf(secret: string, code: string) {
  const now = currentStep();
  return [now, now - 1, now + 1].find((step) => codeAt(secret, step) === code);
}

export type Setup = { secret: string; recovery: string[] };

export const newSetup = (): Setup => ({
  secret: base32(randomBytes(20)),
  recovery: Array.from({ length: 6 }, () =>
    base32(randomBytes(10)).slice(0, 12).replace(/(.{4})(?=.)/g, "$1-"),
  ),
});

const digest = (code: string) => createHash("sha256").update(code).digest("hex");
const clean = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Turns on the second step, once the app has shown that it makes the right codes. */
export async function enrol(database: Database, userId: string, setup: Setup, input: string) {
  const step = stepOf(setup.secret, clean(input));
  if (step === undefined) return { error: "That code is not right. Use the newest one in the app." };
  const rows = await database.query(
    `update ops.users set totp_secret = $2, totp_step = $3, recovery_hashes = $4
     where id = $1 and totp_secret is null returning id`,
    [userId, setup.secret, step, setup.recovery.map((code) => digest(clean(code)))],
  );
  if (!rows.length) return { error: "The second step is already set up. Log in again." };
  await clearAttempts(database, userId);
  return null;
}

/** Checks a code from the app, or a recovery code. Either works only once. */
export async function checkCode(database: Database, userId: string, input: string) {
  if (!(await countAttempt(database, userId))) return { error: LOCKED };
  const [user] = await database.query("select totp_secret from ops.users where id = $1", [userId]);
  const code = clean(input);
  const step = user?.totp_secret ? stepOf(user.totp_secret, code) : undefined;
  const used =
    step !== undefined
      ? await database.query(
          "update ops.users set totp_step = $2 where id = $1 and totp_step < $2 returning id",
          [userId, step],
        )
      : await database.query(
          `update ops.users set recovery_hashes = array_remove(recovery_hashes, $2)
           where id = $1 and $2 = any(recovery_hashes) returning id`,
          [userId, digest(code)],
        );
  if (!used.length) return { error: "That code is wrong or has already been used. Wait for a new one." };
  await clearAttempts(database, userId);
  return null;
}
