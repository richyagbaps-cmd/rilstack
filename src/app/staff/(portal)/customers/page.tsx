import Link from "next/link";
import { notFound } from "next/navigation";
import { listCustomers, seesCustomers } from "../../../../lib/customers.ts";
import { db } from "../../../../lib/db.ts";
import { has, naira, seesPrices, when } from "../../../../lib/rules.ts";
import { requireUser } from "../../../../lib/session.ts";
import { quickAction } from "../../more-actions.ts";
import { Top } from "../../pieces.tsx";

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string; bin?: string; owing?: string }> }) {
  const user = await requireUser();
  if (!seesCustomers(user)) notFound();
  const { q = "", bin, owing } = await searchParams;
  const money = seesPrices(user);
  let rows = await listCustomers((await db()).query, q, { bin: bin === "1" });
  if (owing === "1") rows = rows.filter((r) => Number(r.balance) > 0).sort((a, b) => Number(b.overdue) - Number(a.overdue) || Number(b.balance) - Number(a.balance));
  const owed = rows.reduce((t, r) => t + Number(r.balance), 0);
  const overdue = rows.reduce((t, r) => t + Number(r.overdue), 0);
  return (
    <div className="space-y-6">
      <Top title="Customers">
        <Link className="chip" aria-current={!bin && !owing ? "page" : undefined} href="/staff/customers">All</Link>
        {money && <Link className="chip" aria-current={owing ? "page" : undefined} href="/staff/customers?owing=1">With a balance</Link>}
        {has(user, "director") && <Link className="chip" aria-current={bin ? "page" : undefined} href="/staff/customers?bin=1">Recycle bin</Link>}
      </Top>
      <p className="max-w-2xl text-ink/75">One record per phone number. Every order joins its customer by itself, so the same customer across many orders is one record.</p>
      <form className="flex max-w-xl gap-2">
        {bin && <input type="hidden" name="bin" value="1" />}
        {owing && <input type="hidden" name="owing" value="1" />}
        <input name="q" defaultValue={q} placeholder="Search by name or phone" className="w-full rounded-lg border border-ink/45 bg-surface px-3.5 py-2.5" />
        <button className="btn bg-brand text-onbrand">Search</button>
      </form>
      {money && !bin && (
        <dl className="grid gap-3 sm:grid-cols-3">
          <div className="stat"><dt>Customers shown</dt><dd>{rows.length}</dd></div>
          <div className="stat"><dt>They owe</dt><dd>{naira(owed)}</dd></div>
          <div className="stat"><dt>Of which overdue</dt><dd className={overdue ? "text-danger" : ""}>{naira(overdue)}</dd></div>
        </dl>
      )}
      <div className="card overflow-x-auto !p-0">
        <table className="w-full min-w-[40rem] text-sm">
          <thead>
            <tr className="border-b border-line text-left">
              <th className="px-5 py-3">Customer</th>
              <th className="px-3 py-3">Phone</th>
              <th className="px-3 py-3 text-right">Orders</th>
              {money && <th className="px-3 py-3 text-right">Total spend</th>}
              {money && <th className="px-3 py-3 text-right">Balance</th>}
              <th className="px-5 py-3 text-right">{bin ? "" : "Last order"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-pale/60">
                <td className="px-5 py-3">
                  <Link href={`/staff/customers/${r.id}`} className="font-semibold hover:underline">{r.name}</Link>
                  {r.notes && <span className="block max-w-xs truncate text-ink/60">{r.notes}</span>}
                </td>
                <td className="px-3 py-3 tabular-nums">{r.phone}</td>
                <td className="px-3 py-3 text-right tabular-nums">{r.orders}</td>
                {money && <td className="px-3 py-3 text-right tabular-nums">{naira(Number(r.spend))}</td>}
                {money && (
                  <td className="px-3 py-3 text-right tabular-nums">
                    {Number(r.balance) ? naira(Number(r.balance)) : "–"}
                    {Number(r.overdue) > 0 && <span className="block text-xs font-semibold text-danger">{naira(Number(r.overdue))} overdue</span>}
                  </td>
                )}
                <td className="px-5 py-3 text-right text-ink/75">
                  {bin ? (
                    <form action={quickAction}>
                      <input type="hidden" name="what" value="restore_customer" />
                      <input type="hidden" name="customer_id" value={r.id} />
                      <button className="font-semibold text-accent underline">Bring back</button>
                    </form>
                  ) : r.last_order ? when(r.last_order) : "–"}
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="px-5 py-8 text-center text-ink/60">No customers found.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
