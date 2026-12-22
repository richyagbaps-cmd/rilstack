import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Setup } from "./codes.ts";
import { db } from "./db.ts";
import { record } from "./guard.ts";
import { isOffline } from "./offline.ts";
import type { User } from "./rules.ts";
import { TEST_CODE, isTestMode, testEmail } from "./test-mode.ts";

const live = process.env.NODE_ENV === "production";
const COOKIE = live ? "__Secure-staff" : "staff_session";
const HOURS = 12;
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const options = { httpOnly: true, secure: live, sameSite: "lax", path: "/staff" } as const;

/** Vercel sets this header itself, so a visitor cannot fake it. */
export async function visitorIp() {
  if (isOffline()) return "office computer";
  return ((await headers()).get("x-forwarded-for") ?? "").split(",")[0].trim().slice(0, 64) || "unknown";
}

/** `verified` is false between the password and the code; such a session opens nothing. */
export async function visitorAgent() {
  return ((await headers()).get("user-agent") ?? "").slice(0, 300);
}

export async function startSession(userId: string, verified: boolean) {
  await endSession();
  const token = randomBytes(32).toString("hex");
  const hours = verified ? HOURS : 0.25;
  const expires = new Date(Date.now() + hours * 3_600_000);
  const database = await db();
  await database.query("delete from ops.sessions where expires_at < now()");
  await database.query(
    "insert into ops.sessions (token_hash, user_id, expires_at, verified, ip, agent) values ($1,$2,$3,$4,$5,$6)",
    [digest(token), userId, expires.toISOString(), verified, await visitorIp(), await visitorAgent()],
  );
  (await cookies()).set(COOKIE, token, { ...options, expires });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) {
    await (await db()).query("delete from ops.sessions where token_hash = $1", [digest(token)]);
  }
  jar.delete({ name: COOKIE, path: "/staff" });
}

// Test sessions live in the cookie alone, because the test database can reset at any time.
const testToken = (role: string) => `test.${role}.${digest(`${TEST_CODE}:${role}`)}`;

export async function startTestSession(role: string) {
  (await cookies()).set(COOKIE, testToken(role), options);
}

async function testUser(token: string): Promise<User | undefined> {
  const role = token.split(".")[1] ?? "";
  if (token !== testToken(role)) return undefined;
  const [user] = await (await db()).query(
    "select id, name, email, role, extra_roles from ops.users where email = $1",
    [testEmail(role)],
  );
  return user as User | undefined;
}

type Session = User & { verified: boolean; must_change: boolean; enrolled: boolean; setup: Setup | null };

/** Whoever holds this browser's cookie. Ends after 30 minutes without use. */
const currentSession = cache(async (): Promise<Session | undefined> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return undefined;
  if (isTestMode()) {
    const user = await testUser(token);
    return user && { ...user, verified: true, must_change: false, enrolled: true, setup: null };
  }
  const [row] = await (await db()).query(
    `update ops.sessions s set last_seen = now() from ops.users u
     where u.id = s.user_id and s.token_hash = $1 and u.active
       and s.expires_at > now() and s.last_seen > now() - interval '30 minutes'
     returning u.id, u.name, u.email, u.role,
       array(select distinct r from unnest(u.extra_roles || coalesce((select array_agg(g.role) from ops.grants g
         where g.user_id = u.id and g.ended_at is null and now() between g.starts_at and g.ends_at), '{}')) r) as extra_roles,
       coalesce(u.signer_until > now() and coalesce(u.signer_from <= now(), true), false) as signs,
       u.must_change or (u.role in ('director','accountant') and u.password_changed_at < now() - interval '90 days') as must_change,
       s.verified, s.setup, u.totp_secret is not null as enrolled`,
    [digest(token)],
  );
  return row as Session | undefined;
});

/** The fully signed-in staff member, or a redirect to the step they still have to do. */
export const requireUser = cache(async (): Promise<User> => {
  const { id, name, email, role, extra_roles, signs, must_change } = await requireVerified();
  if (must_change) redirect("/staff/password");
  return { id, name, email, role, extra_roles, signs };
});

/** Like requireUser, but also lets in someone who still has to choose their own password. */
export async function requireVerified() {
  const session = await currentSession();
  if (!session) redirect("/staff/login");
  if (!session.verified) redirect("/staff/verify");
  return session;
}

/** Someone who has given the right password and not yet the code. */
export async function requirePending() {
  const session = await currentSession();
  if (!session) redirect("/staff/login");
  if (session.verified) redirect("/staff");
  return session;
}

/** Keeps the key being set up, and returns the one in force if two pages load at once. */
export async function saveSetup(setup: Setup): Promise<Setup> {
  const token = (await cookies()).get(COOKIE)?.value ?? "";
  const [row] = await (await db()).query(
    "update ops.sessions set setup = coalesce(setup, $2::jsonb) where token_hash = $1 returning setup",
    [digest(token), JSON.stringify(setup)],
  );
  return (row?.setup as Setup) ?? redirect("/staff/login");
}

/** Keeps a record of who opened financial records. */
export const noteRead = cache(async (user: User, what: string) =>
  record(await db(), what, await visitorIp(), user.id, "read"),
);

/** This person's logins, newest first, with the one in this browser marked. */
export async function mySessions(userId: string) {
  const token = (await cookies()).get(COOKIE)?.value ?? "";
  return (await db()).query(
    `select id, ip, agent, started_at, last_seen, token_hash = $2 as here from ops.sessions
     where user_id = $1 and verified and expires_at > now() and last_seen > now() - interval '30 minutes'
     order by last_seen desc`,
    [userId, digest(token)],
  );
}

/** Ends one of this person's logins, or all but this one. */
export async function endSessions(userId: string, id: string | "others") {
  const token = (await cookies()).get(COOKIE)?.value ?? "";
  if (id === "others") {
    await (await db()).query("delete from ops.sessions where user_id = $1 and token_hash <> $2", [userId, digest(token)]);
  } else {
    await (await db()).query("delete from ops.sessions where user_id = $1 and id::text = $2 and token_hash <> $3", [userId, id, digest(token)]);
  }
}
