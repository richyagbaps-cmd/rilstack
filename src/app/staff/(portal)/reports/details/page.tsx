import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "../../../../../lib/db.ts";
import { canSeeFinance } from "../../../../../lib/finance.ts";
import { KIND_NAMES, address, behind, describe, facts, reach, readPivot } from "../../../../../lib/pivot.ts";
import { naira } from "../../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../../lib/session.ts";
import { PdfLink, Top } from "../../../pieces.tsx";

/** The orders or payments that add up to one number on a report. */
export default async function Details({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requireUser();
  const p = readPivot(await searchParams);
  if (!reach(user, p.kind)) redirect("/staff");
  await noteRead(user, `Opened what is behind a report: ${KIND_NAMES[p.kind]}, ${describe(p)}`);
  const rows = behind((await facts((await db()).query, user, p)).kept);
  return (
    <div className="space-y-6">
      <Top title={naira(rows.reduce((t, r) => t + r.amount, 0))}>
        <PdfLink what="behind" with={Object.fromEntries(new URLSearchParams(address(p)))} />
        <a className="chip" href={`/staff/reports/export?details=1&${address(p)}`}>Download for Excel</a>
      </Top>
      <p>
        {KIND_NAMES[p.kind]}, {describe(p)}. {rows.length === 1 ? "1 record" : `${rows.length.toLocaleString("en-NG")} records`}.
      </p>
      <ul className="card-list text-sm">
        {rows.slice(0, 500).map((r, i) => (
          <li key={i} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-2.5">
            <span className="min-w-0">
              {r.day},{" "}
              {r.order || (r.entry && canSeeFinance(user)) ? (
                <Link className="font-medium underline" href={r.order ? `/staff/orders/${r.order}` : `/staff/finance/journal?entry=${r.entry}`}>{r.title}</Link>
              ) : r.title}
              , {r.who}
            </span>
            <span className="font-bold tabular-nums">{naira(r.amount)}</span>
          </li>
        ))}
      </ul>
      {rows.length > 500 && <p className="text-sm text-ink/75">The first 500. The downloads have them all.</p>}
    </div>
  );
}
