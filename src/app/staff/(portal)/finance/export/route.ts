import { db } from "../../../../../lib/db.ts";
import { REPORTS, canSeeFinance } from "../../../../../lib/finance.ts";
import { noteRead, requireUser } from "../../../../../lib/session.ts";
import { csv } from "../../../csv.ts";
import { chosenReport } from "../../../report-range.ts";

export async function GET(request: Request) {
  const user = await requireUser();
  if (!canSeeFinance(user)) return new Response("Not found", { status: 404 });
  const search = new URL(request.url).searchParams;
  const { name, from, to, who } = chosenReport({
    name: search.get("name"), from: search.get("from"), to: search.get("to"), who: search.get("who"),
  });
  await noteRead(user, `Downloaded the report: ${REPORTS[name].name}`);
  const report = await REPORTS[name].run((await db()).query, { from, to, who });
  return csv(`${name}-${to}`, [[report.title], report.columns, ...report.rows, ...(report.totals ? [report.totals] : [])]);
}
