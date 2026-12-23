import Link from "next/link";
import { db } from "../../../../lib/db.ts";
import { canSeeFinance, journal, overview } from "../../../../lib/finance.ts";
import { naira, today } from "../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../lib/session.ts";
import { Entries } from "../../entries.tsx";
import { PdfLink, Top } from "../../pieces.tsx";


export default async function Finance() {
  const user = await requireUser();
  if (!canSeeFinance(user)) return null;
  await noteRead(user, "Opened the finance overview");
  const { query } = await db();
  const { cards, alerts } = await overview(query);
  const entries = await journal(query, { limit: 10 });
  const asked = (await query(
    "select count(*)::int as n from ops.ledger_queries where answer is null",
  ))[0].n as number;
  return (
    <div className="space-y-10">
      <section>
        <Top title="Finance"><PdfLink what="finance" /></Top>
        <form id="report" action="/staff/pdf" method="get" className="card mt-4 scroll-mt-20 flex flex-wrap items-end gap-4 print:hidden">
          <input type="hidden" name="what" value="full-report" />
          <div className="mr-auto">
            <p className="font-semibold">Full financial report</p>
            <p className="text-sm text-ink/75">Profit and loss, balance sheet, cash, customers who owe, bills, sales, commission, VAT and stock, in one PDF.</p>
          </div>
          <label className="text-sm font-medium">
            From
            <input type="date" name="from" defaultValue={`${today().slice(0, 4)}-01-01`} className="mt-1 block rounded-[10px] border border-white/15 bg-canvas px-3 py-2" />
          </label>
          <label className="text-sm font-medium">
            To
            <input type="date" name="to" defaultValue={today()} className="mt-1 block rounded-[10px] border border-white/15 bg-canvas px-3 py-2" />
          </label>
          <button className="btn bg-brand text-onbrand">Download report</button>
        </form>
        {(alerts.length > 0 || asked > 0) && (
          <ul className="mt-4 space-y-1 rounded-xl bg-note p-5 sm:p-6">
            {asked > 0 && (
              <li>
                <Link className="underline" href="/staff/finance/journal?open=1">
                  {asked === 1 ? "1 question from the director is" : `${asked} questions from the director are`} unanswered.
                </Link>
              </li>
            )}
            {alerts.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        )}
        <dl className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
          {cards.map(([label, value, href]) => (
            <div key={label} className="stat">
              <dt>{label}</dt>
              <dd>
                <Link className="hover:underline" href={href}>
                  {typeof value === "number" ? naira(value) : value}
                </Link>
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h2 className="heading">Latest entries</h2>
        <Entries entries={entries} user={user} />
      </section>
    </div>
  );
}
