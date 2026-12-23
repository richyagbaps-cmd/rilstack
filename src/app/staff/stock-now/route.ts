import { freeToSell } from "../../../lib/catalog.ts";
import { db } from "../../../lib/db.ts";
import { requireUser } from "../../../lib/session.ts";

export const dynamic = "force-dynamic";

/** What is free to sell right now, so an order being typed shows stock that keeps up with other orders. */
export async function GET(request: Request) {
  await requireUser();
  const except = new URL(request.url).searchParams.get("except") ?? undefined;
  const ok = except && /^[0-9a-f-]{36}$/i.test(except) ? except : undefined;
  return Response.json(await freeToSell((await db()).query, ok), { headers: { "Cache-Control": "no-store" } });
}
