import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { COMPANY } from "../../../../../company.ts";
import { statementOf } from "../../../../../../lib/customers.ts";
import { db } from "../../../../../../lib/db.ts";
import { isDate } from "../../../../../../lib/input.ts";
import { naira, seesPrices, today } from "../../../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../../../lib/session.ts";
import { PrintButton } from "../../../../forms.tsx";

export default async function Statement({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ to?: string }> }) {
  const user = await requireUser();
  if (!seesPrices(user)) notFound();
  const { to: asked } = await searchParams;
  const to = asked && isDate(asked) ? asked : today();
  const s = await statementOf((await db()).query, (await params).id, to);
  if (!s) notFound();
  await noteRead(user, `Opened the statement of account for ${s.customer.name}`);
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/staff/customers/${s.customer.id}`} className="underline">Back to {s.customer.name}</Link>
        <form className="flex items-center gap-2 text-sm">
          <label>Balance on <input type="date" name="to" defaultValue={to} className="ml-1 rounded-lg border border-ink/45 bg-surface px-2 py-1.5" /></label>
          <button className="chip">Show</button>
          <PrintButton />
        </form>
      </div>
      <div className="paper space-y-6 bg-surface p-6 ring-1 ring-line print:p-0 print:ring-0 sm:p-10">
        <header className="flex flex-wrap items-start justify-between gap-6 border-t-[6px] border-accent pt-6">
          <div className="flex items-center gap-4">
            <Image src="/images/rick-investments-logo.png" alt="" width={56} height={56} />
            <div className="text-sm">
              <p className="text-base font-bold">{COMPANY.name}</p>
              <p className="text-ink/70">{COMPANY.address}</p>
              <p className="text-ink/70">{COMPANY.phone} · {COMPANY.email} · RC {COMPANY.rc}</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold tracking-tight">STATEMENT OF ACCOUNT</p>
            <p className="text-sm text-ink/70">As at {to}</p>
          </div>
        </header>
        <div className="rounded-lg bg-pale p-4 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink/60">Customer</p>
          <p className="mt-1 font-semibold">{s.customer.name}</p>
          <p>{s.customer.phone}{s.customer.address && ` · ${s.customer.address}`}</p>
          <p className="text-ink/70">Payment terms: {s.customer.terms_days ? `${s.customer.terms_days} days` : "on delivery"}</p>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-ink text-[11px] uppercase tracking-wider text-white">
            <tr>
              <th className="px-3 py-2 text-left">Date</th>
              <th className="px-3 py-2 text-left">Order</th>
              <th className="px-3 py-2 text-left">Details</th>
              <th className="px-3 py-2 text-right">Charged</th>
              <th className="px-3 py-2 text-right">Paid</th>
              <th className="px-3 py-2 text-right">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {s.rows.map((r, i) => (
              <tr key={i}>
                <td className="px-3 py-2 tabular-nums">{r.date}</td>
                <td className="px-3 py-2">{r.ref}</td>
                <td className="px-3 py-2">{r.what}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.charged ? naira(r.charged) : ""}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.paid ? naira(r.paid) : ""}</td>
                <td className="px-3 py-2 text-right tabular-nums">{naira(r.balance)}</td>
              </tr>
            ))}
            {!s.rows.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-ink/60">Nothing invoiced or paid up to this date.</td></tr>}
          </tbody>
        </table>
        <p className="flex justify-between bg-accent px-4 py-3 font-bold text-white">
          <span>{s.balance >= 0 ? "BALANCE DUE" : "IN CREDIT"}</span>
          <span className="tabular-nums">{naira(Math.abs(s.balance))}</span>
        </p>
        <p className="text-xs text-ink/60">Please call {COMPANY.phone} if anything here does not match your records.</p>
      </div>
    </div>
  );
}
