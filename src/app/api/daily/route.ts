import { timingSafeEqual } from "node:crypto";
import { daily } from "../../../lib/daily.ts";
import { db } from "../../../lib/db.ts";

export const maxDuration = 60;

/** Called by Vercel every morning. Without the secret it does nothing. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = request.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  if (!secret || given.length !== want.length || !timingSafeEqual(Buffer.from(given), Buffer.from(want))) {
    return new Response("Not found", { status: 404 });
  }
  const done = await daily(await db());
  return Response.json({ ok: true, done });
}
