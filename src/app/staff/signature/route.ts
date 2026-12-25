import { db } from "../../../lib/db.ts";
import { requireUser } from "../../../lib/session.ts";
import { handSignature } from "../../../lib/signature.ts";

/** The director's signature, for staff screens and printouts only. Never cached. */
export async function GET() {
  await requireUser();
  const png = await handSignature((await db()).query);
  if (!png) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
