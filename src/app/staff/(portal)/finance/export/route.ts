import { db } from "../../../../../lib/db.ts";
import { REPORTS, canSeeFinance } from "../../../../../lib/finance.ts";
import { noteRead, requireUser } from "../../../../../lib/session.ts";
import { chosenReport } from "../../../report-range.ts";

// A leading = + - or @ would run as a formula when the file is opened in Excel.
const cell = (value: string | number) =>
  typeof value === "number"
    ? (value / 100).toFixed(2)
    : `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;

export async function GET(request: Request) {
  const user = await requireUser();
  if (!canSeeFinance(user)) return new Response("Not found", { status: 404 });
  const search = new URL(request.url).searchParams;
  const { name, from, to } = chosenReport({
    name: search.get("name"), from: search.get("from"), to: search.get("to"),
  });
  await noteRead(user, `Downloaded the report: ${REPORTS[name].name}`);
  const report = await REPORTS[name].run((await db()).query, { from, to });
  const rows = [[report.title], report.columns, ...report.rows, ...(report.totals ? [report.totals] : [])];
  return new Response(`\ufeff${rows.map((r) => r.map(cell).join(",")).join("\r\n")}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}-${to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
