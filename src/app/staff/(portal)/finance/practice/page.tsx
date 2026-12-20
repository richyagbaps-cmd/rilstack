import Link from "next/link";
import { db } from "../../../../../lib/db.ts";
import { canSeeFinance } from "../../../../../lib/finance.ts";
import { KINDS } from "../../../../../lib/practice.ts";
import { naira } from "../../../../../lib/rules.ts";
import { requireUser } from "../../../../../lib/session.ts";

const money = (kobo: string | number) => naira(Number(kobo)).replace(/\.00$/, "");
const COLOURS: Record<string, string> = {
  sale: "bg-mint", shipment: "bg-sky", cost: "bg-peach", stock: "bg-maize", plant: "bg-[#e3f3fd]",
};
const month = (value: string, style: "long" | "short" = "long") =>
  new Date(`${value}-01T00:00:00Z`).toLocaleString("en-GB", { month: style, timeZone: "UTC" });

/** A made-up year. It has its own table and never touches the real books. */
export default async function Practice({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  if (!canSeeFinance(await requireUser())) return null;
  const { query } = await db();
  const months = await query(
    `select to_char(day, 'YYYY-MM') as month, sum(money_in) as money_in, sum(money_out) as money_out,
            sum(kilos) as kilos, count(*) filter (where kind = 'sale') as sales
     from ops.practice_log group by 1 order by 1`,
  );
  if (!months.length) return <p className="card">No demo year has been loaded yet.</p>;
  const search = await searchParams;
  const shown = months.find((m) => m.month === search.month)?.month ?? months[0].month;
  const kind = Object.hasOwn(KINDS, search.kind ?? "") ? search.kind : "";
  const rows = await query(
    `select id, day::text, kind, title, details, money_in, money_out, kilos from ops.practice_log
     where to_char(day, 'YYYY-MM') = $1 and ($2 = '' or kind = $2) order by day, id`,
    [shown, kind],
  );
  const kinds = (await query("select distinct kind from ops.practice_log")).map((r) => r.kind as string);
  const sum = (key: string) => months.reduce((total, m) => total + Number(m[key]), 0);
  const days = [...new Set(rows.map((r) => r.day as string))];
  const link = (m: string, k: string) => `/staff/finance/practice?month=${m}${k ? `&kind=${k}` : ""}`;
  return (
    <div className="space-y-8">
      <div>
        <h1 className="title">Demo year {shown.slice(0, 4)}</h1>
        <p className="mt-3 max-w-2xl rounded-3xl bg-maize px-5 py-4">
          <strong>Nothing here is real.</strong> It is a made-up year built from the business plan, for learning and for showing how the
          app works. The customers and sales are examples. It is kept apart from your orders and your books.
        </p>
      </div>
      <dl className="grid gap-4 sm:grid-cols-3">
        {[
          ["Money in", money(sum("money_in")), "bg-mint"],
          ["Money out", money(sum("money_out")), "bg-peach"],
          ["Left over, before tax", money(sum("money_in") - sum("money_out")), "bg-white"],
        ].map(([label, value, colour]) => (
          <div key={label} className={`rounded-[2rem] p-6 ${colour}`}>
            <dt>{label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <section className="card">
        <h2 className="heading">Month by month</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full whitespace-nowrap text-sm tabular-nums">
            <thead>
              <tr className="border-b border-ink/40">
                {["Month", "Sales", "Tons sold", "Money in", "Money out", "Left over"].map((h, i) => (
                  <th key={h} className={`py-2 font-medium ${i ? "pl-4 text-right" : "text-left"}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month} className={`border-b border-ink/10 ${m.month === shown ? "font-bold" : ""}`}>
                  <td className="py-2">
                    <Link className="underline" href={link(m.month, kind)}>
                      {month(m.month)}
                    </Link>
                  </td>
                  {[String(m.sales), (Number(m.kilos) / 1000).toFixed(1), money(m.money_in), money(m.money_out), money(Number(m.money_in) - Number(m.money_out))].map((v, i) => (
                    <td key={i} className="py-2 pl-4 text-right">
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold">
                <td className="py-2">Year</td>
                {[String(sum("sales")), (sum("kilos") / 1000).toFixed(1), money(sum("money_in")), money(sum("money_out")), money(sum("money_in") - sum("money_out"))].map((v, i) => (
                  <td key={i} className="py-2 pl-4 text-right">
                    {v}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
        <a className="mt-4 inline-block underline" href="/staff/finance/practice/export">
          Download the whole year for Excel
        </a>
      </section>
      <section>
        <h2 className="heading">Log for {month(shown)}</h2>
        <nav aria-label="Month" className="mt-4 flex flex-wrap gap-2 text-sm">
          {months.map((m) => (
            <Link key={m.month} href={link(m.month, kind)} scroll={false} aria-current={m.month === shown ? "page" : undefined} className="rounded-full bg-white px-4 py-2 font-bold aria-[current]:bg-ink aria-[current]:text-white">
              {month(m.month, "short")}
            </Link>
          ))}
        </nav>
        <nav aria-label="Type" className="mt-3 flex flex-wrap gap-2 text-sm">
          {[["", "Everything"], ...Object.entries(KINDS).filter(([k]) => kinds.includes(k))].map(([value, label]) => (
            <Link key={value} href={link(shown, value)} scroll={false} aria-current={kind === value ? "page" : undefined} className="rounded-full bg-white px-4 py-2 font-bold aria-[current]:bg-ink aria-[current]:text-white">
              {label}
            </Link>
          ))}
        </nav>
        {!rows.length && <p className="soft mt-5">Nothing of this type in {month(shown)}.</p>}
        <div className="mt-5 space-y-4">
          {days.map((day) => (
            <section key={day} className="card">
              <h3 className="font-bold">
                {new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}
              </h3>
              <ul className="mt-1 text-sm">
                {rows
                  .filter((r) => r.day === day)
                  .map((r) => (
                    <li key={r.id} className="flex flex-wrap justify-between gap-x-6 gap-y-1 border-b border-ink/10 py-3 last:border-0">
                      <div className="min-w-0 flex-1 basis-64">
                        <p>
                          <span className={`mr-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${COLOURS[r.kind]}`}>{KINDS[r.kind]}</span>
                          <span className="font-bold">{r.title}</span>
                        </p>
                        {r.details && <p className="soft mt-1">{r.details}</p>}
                      </div>
                      {(Number(r.money_in) > 0 || Number(r.money_out) > 0) && (
                        <p className="font-bold tabular-nums">
                          {Number(r.money_in) > 0 ? `${money(r.money_in)} in` : `${money(r.money_out)} out`}
                        </p>
                      )}
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      </section>
    </div>
  );
}
