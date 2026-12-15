import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "./db.ts";
import type { User } from "./rules.ts";

const COOKIE = "staff_session";
const HOURS = 12;
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export async function startSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + HOURS * 3_600_000);
  const database = await db();
  await database.query("delete from ops.sessions where expires_at < now()");
  await database.query(
    "insert into ops.sessions (token_hash, user_id, expires_at) values ($1,$2,$3)",
    [digest(token), userId, expires.toISOString()],
  );
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/staff",
    expires,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) {
    await (await db()).query("delete from ops.sessions where token_hash = $1", [digest(token)]);
  }
  jar.delete({ name: COOKIE, path: "/staff" });
}

/** The signed-in staff member, or a redirect to the login page. */
export const requireUser = cache(async (): Promise<User> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (token) {
    const [user] = await (await db()).query(
      `select u.id, u.name, u.email, u.role from ops.sessions s
       join ops.users u on u.id = s.user_id
       where s.token_hash = $1 and s.expires_at > now() and u.active`,
      [digest(token)],
    );
    if (user) return user as User;
  }
  redirect("/staff/login");
});
