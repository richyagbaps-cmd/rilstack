import { db } from "../../../../../../lib/db.ts";
import { canSeeFinance } from "../../../../../../lib/finance.ts";
import { KINDS } from "../../../../../../lib/practice.ts";
import { requireUser } from "../../../../../../lib/session.ts";
import { csv } from "../../../../csv.ts";

export async function GET() {
  if (!canSeeFinance(await requireUser())) return new Response("Not found", { status: 404 });
  const rows = await (await db()).query(
    "select day::text, kind, title, details, money_in, money_out, kilos from ops.practice_log order by day, id",
  );
  return csv("practice-year", [
    ["PRACTICE ONLY, made-up figures"],
    ["Date", "Type", "What happened", "Details", "Money in", "Money out", "Kilos"],
    ...rows.map((r) => [r.day, KINDS[r.kind] ?? r.kind, r.title, r.details, Number(r.money_in), Number(r.money_out), String(Number(r.kilos))]),
  ]);
}
