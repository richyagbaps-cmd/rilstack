import { db } from "../../../../../lib/db.ts";
import { REPORTS, canSeeFinance, whoList } from "../../../../../lib/finance.ts";
import { noteRead, requireUser } from "../../../../../lib/session.ts";
import { PrintButton, field } from "../../../forms.tsx";
import { PdfLink, ReportTable } from "../../../pieces.tsx";
import { chosenReport } from "../../../report-range.ts";

const WHO = { customer: "Which customer", supplier: "Which supplier", seller: "Which person" };

export default async function ReportPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requireUser();
  if (!canSeeFinance(user)) return null;
  const { name, from, to, who: asked } = chosenReport(await searchParams);
  await noteRead(user, `Opened the report: ${REPORTS[name].name}`);
  const { query } = await db();
  const kind = REPORTS[name].who;
  const people = kind ? await whoList(query, kind) : [];
  const who = people.find(([id]) => id === asked)?.[0] ?? people[0]?.[0];
  const report = !kind || who ? await REPORTS[name].run(query, { from, to, who }) : { title: REPORTS[name].name, columns: [], rows: [] };
  const chosen = new URLSearchParams({ name, from, to, ...(who && { who }) });
  return (
    <div className="space-y-6">
      {/* A new key puts the form back in step with the address after a report is changed. */}
      <form key={chosen.toString()} className="card grid items-end gap-4 sm:grid-cols-4 print:hidden">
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
        <button className="btn bg-brand text-onbrand">Show</button>
        {kind && people.length > 0 && (
          <label className="text-sm font-medium sm:col-span-2">
            {WHO[kind]}
            <select className={field} name="who" defaultValue={who}>
              {people.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
      </form>
      <h1 className="title">{report.title}</h1>
      <ReportTable report={report} />
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <PdfLink what="report" with={{ name, from, to, who }} />
        <a className="chip" href={`/staff/finance/export?${chosen}`}>
          Download for Excel
        </a>
        <PrintButton />
      </div>
    </div>
  );
}
