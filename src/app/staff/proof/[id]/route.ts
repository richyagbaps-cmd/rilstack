import { db } from "../../../../lib/db.ts";
import { has } from "../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../lib/session.ts";

/** The screenshot attached to a transfer. Only the accountant and director can open it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!has(user, "accountant", "director")) return new Response("Not found", { status: 404 });
  const { id } = await params;
  const [row] = await (await db()).query("select proof, proof_type, reference from ops.payments where id::text = $1 and proof is not null", [id]);
  if (!row) return new Response("Not found", { status: 404 });
  await noteRead(user, `Opened the proof of transfer ${row.reference || id}`);
  return new Response(new Uint8Array(row.proof as Buffer), {
    headers: { "Content-Type": String(row.proof_type), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
