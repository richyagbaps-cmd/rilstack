import { db } from "../../../../../lib/db.ts";
import { REPORTS, canSeeFinance } from "../../../../../lib/finance.ts";
import { naira } from "../../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../../lib/session.ts";
import { PrintButton, field } from "../../../forms.tsx";
import { chosenReport } from "../../../report-range.ts";

const show = (cell: string | number) => (typeof cell === "number" ? naira(cell) : cell);

export default async function ReportPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requireUser();
  if (!canSeeFinance(user)) return null;
  const { name, from, to } = chosenReport(await searchParams);
  await noteRead(user, `Opened the report: ${REPORTS[name].name}`);
  const report = await REPORTS[name].run((await db()).query, { from, to });
  const side = (i: number) => (i ? "pl-3 text-right" : "pr-3 text-left");
  return (
    <div className="space-y-6">
      <form className="grid items-end gap-4 sm:grid-cols-4 print:hidden">
        <label className="text-sm font-medium">
          Report
          <select className={field} name="name" defaultValue={name}>
            {Object.entries(REPORTS).map(([value, r]) => (
              <option key={value} value={value}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          From
          <input className={field} type="date" name="from" defaultValue={from} />
        </label>
        <label className="text-sm font-medium">
          To
          <input className={field} type="date" name="to" defaultValue={to} />
        </label>
        <button className="rounded-md bg-ink px-4 py-2 font-semibold text-white hover:bg-[#243d5e]">Show</button>
      </form>
      <h1 className="font-slab text-2xl font-bold">{report.title}</h1>
      {report.rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b border-slate-400">
                {report.columns.map((c, i) => (
                  <th key={i} className={`py-2 font-medium ${side(i)}`}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row, r) => (
                <tr key={r} className={`border-b border-slate-200 ${/^(Total |Gross)/.test(String(row[0])) ? "font-semibold" : ""}`}>
                  {row.map((cell, i) => (
                    <td key={i} className={`py-2 ${side(i)}`}>
                      {show(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {report.totals && (
              <tfoot>
                <tr className="font-bold">
                  {report.totals.map((cell, i) => (
                    <td key={i} className={`py-2 ${side(i)}`}>
                      {show(cell)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      ) : (
        <p className="text-slate-600">Nothing to show for these dates.</p>
      )}
      <div className="flex flex-wrap items-center gap-5 print:hidden">
        <PrintButton />
        <a className="underline" href={`/staff/finance/export?name=${name}&from=${from}&to=${to}`}>
          Download for Excel
        </a>
      </div>
    </div>
  );
}
