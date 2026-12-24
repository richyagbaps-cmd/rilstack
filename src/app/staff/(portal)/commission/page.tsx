import type { Metadata } from "next";
import Link from "next/link";
import { RATE_KEYS, commissionEntries, commissionOwed, commissionSettings, paidAtOnce, payoutList, rateKey } from "../../../../lib/commission.ts";
import { db } from "../../../../lib/db.ts";
import { chart } from "../../../../lib/finance.ts";
import { covers, has, naira, today, when } from "../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../lib/session.ts";
import { bookAction } from "../../actions.ts";
import { ActionForm, field } from "../../forms.tsx";
import { Area, BankSelect, Text, type Bank } from "../../order-forms.tsx";
import { HowPaid, PdfLink, Top } from "../../pieces.tsx";
import { Empty } from "../../empty.tsx";

export const metadata: Metadata = { title: "Commission" };
const STATE = { approved: "Approved, waiting to be paid", paid: "Paid", cancelled: "Cancelled" } as Record<string, string>;

export default async function Commission({ searchParams }: { searchParams: Promise<{ year?: string; who?: string }> }) {
  const user = await requireUser();
  const office = has(user, "accountant", "director");
  const search = await searchParams;
  const now = Number(today().slice(0, 4));
  const year = Number(search.year) >= 2000 && Number(search.year) <= now ? Number(search.year) : now;
  // Others only ever see their own, whatever the address says.
  const who = office ? search.who : user.id;
  await noteRead(user, who ? "Opened a commission statement" : "Opened the commission page");
  const { query } = await db();
  const settings = await commissionSettings(query);
  const years = (await query("select distinct year from ops.commission_entries order by 1 desc")).map((r) => r.year as number);
  const list = [...new Set([now, ...years])].sort((a, b) => b - a);
  const owed = await commissionOwed(query, year, who);
  const payouts = await payoutList(query, who ?? null);
  const director = has(user, "director");
  const sum = (key: "owed" | "accrued" | "paid" | "waiting") => owed.reduce((t, p) => t + p[key], 0);
  const person = who ? ((await query("select name from ops.users where id::text = $1", [who]))[0]?.name ?? "") : "";
  const entries = who ? (await commissionEntries(query, who, year)).reverse() : [];
  const payable = owed.filter((p) => p.owed > 0);
  const banks = (await chart(query)).filter((a) => a.is_bank).map((a) => ({ code: a.code, name: a.name })) as Bank[];
  return (
    <div className="space-y-8">
      <Top title={!office ? "Your commission" : who ? `Commission of ${person}` : "Commission"}>
        {!office ? <PdfLink what="my-commission" /> : who ? (
          <PdfLink what="report" with={{ name: "commission-statement", who, from: `${year}-01-01`, to: year === now ? today() : `${year}-12-31` }} />
        ) : (
          <PdfLink what="report" with={{ name: "commission-owed", from: `${year}-01-01`, to: year === now ? today() : `${year}-12-31` }} />
        )}
      </Top>
      {office && who && <Link className="underline" href={`/staff/commission?year=${year}`}>Back to everyone</Link>}
      {office ? (
        <div className="max-w-2xl space-y-2">
          <p>
            Commission is worked out on {settings.base === "net_of_tax" ? "the invoice before VAT" : "the invoice total"}, not counting delivery, and earned when the signed invoice goes into the books.
          </p>
          <ul className="soft text-sm">
            {RATE_KEYS.map(([key, label]) => (
              <li key={key}>{label}: {settings.rates[key]}%{paidAtOnce(key) ? ", paid straight away by transfer, cash or cheque" : ", can pay for orders during the year, and what is left is paid out from 23 December"}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="max-w-2xl">
          You earn {settings.rates[rateKey(settings, user)]}% of each sale you bring in, {settings.base === "net_of_tax" ? "before VAT" : "on the invoice total"}, not counting delivery. It is earned when the signed invoice goes into the books
          {paidAtOnce(rateKey(settings, user))
            ? " and paid to you straight away."
            : ". During the year you can use it to pay for your orders: open the order and choose Pay with your commission. What is left is paid out to you from 23 December."}
        </p>
      )}
      <nav className="flex flex-wrap gap-2" aria-label="Year">
        {list.map((y) => (
          <Link key={y} href={`/staff/commission?year=${y}${office && who ? `&who=${who}` : ""}`} aria-current={y === year ? "page" : undefined} className="chip">
            {y}
          </Link>
        ))}
      </nav>
      <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {([["Earned this year", sum("accrued")], ["Paid", sum("paid")], ["Approved, not paid yet", sum("waiting")], ["Still owed", sum("owed")]] as [string, number][]).map(([name, value], i) => (
          <div key={name} className="stat">
            <dt>{year === now ? name : name.replace("this year", `in ${year}`)}</dt>
            <dd>{naira(value)}</dd>
          </div>
        ))}
      </dl>

      {!who && (
        <section>
          <h2 className="heading">Everyone, {year}</h2>
          {!owed.length ? <Empty className="mt-3">No commission yet.</Empty> : (
            <div className="card mt-3 overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-ink/40 text-right">
                    <th className="py-2 pr-3 text-left font-medium">Name</th>
                    {["Sales", "Sold", "Earned", "Taken back", "From before", "Paid", "Owed"].map((h) => <th key={h} className="py-2 pl-3 font-medium">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {owed.map((p) => (
                    <tr key={p.id} className="border-b border-ink/10 text-right">
                      <td className="py-2.5 pr-3 text-left">
                        <Link className="font-medium underline" href={`/staff/commission?year=${year}&who=${p.id}`}>{p.name}</Link>
                        {p.historical && <span className="soft"> (old records)</span>}
                      </td>
                      <td className="pl-3">{p.sales}</td>
                      {[p.base, p.accrued, p.reversed, p.before, p.paid].map((n, i) => <td key={i} className="pl-3">{naira(n)}</td>)}
                      <td className="pl-3 font-bold">{naira(p.owed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {director && !who && payable.length > 0 && today() < `${year}-12-23` && (
        <p className="card soft text-sm">Commission for {year} can be paid out from 23 December {year}. Until then people can use it to pay for their orders.</p>
      )}
      {director && !who && payable.length > 0 && today() >= `${year}-12-23` && (
        <section className="card">
          <h2 className="heading">Approve payment for {year}</h2>
          <p className="soft mt-1 text-sm">Tick who should be paid, change an amount if you want to pay part of it, then approve. The accountant then pays it and records how. Nothing is paid by itself.</p>
          <div className="mt-4">
            <ActionForm key={payable.map((p) => p.id + p.owed).join()} action={bookAction} hidden={{ action: "approve_payouts", year: String(year) }} submit="Approve the ticked ones">
              <ul className="space-y-3">
                {payable.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-4">
                    <label className="flex min-w-0 flex-1 basis-56 items-center gap-3">
                      <input type="checkbox" name={`pay_${p.id}`} /> <span><strong>{p.name}</strong>, owed {naira(p.owed)}</span>
                    </label>
                    <input aria-label={`Amount for ${p.name}`} className={`${field} !mt-0 !w-44`} name={`amount_${p.id}`} inputMode="decimal" defaultValue={(p.owed / 100).toFixed(2)} />
                  </li>
                ))}
              </ul>
            </ActionForm>
          </div>
        </section>
      )}

      {payouts.length > 0 && (
        <section>
          <h2 className="heading">Payments of commission</h2>
          <ul className="card-list mt-3 text-sm">
            {payouts.map((p) => {
              const [gross, tax] = [Number(p.amount_kobo), Number(p.withheld_kobo)];
              return (
                <li key={p.id} className="py-3">
                  <p className="flex flex-wrap justify-between gap-4">
                    <span><strong>{p.person}</strong>, {p.number}, for {p.year}</span>
                    <strong className="tabular-nums">{naira(gross)}</strong>
                  </p>
                  <p className="soft">
                    {STATE[p.status]}. Approved by {p.approver}, {when(p.approved_at)}.
                    {tax > 0 && ` ${naira(tax)} kept back for tax, so ${naira(gross - tax)} goes to them.`}
                    {p.paid && ` Paid ${p.paid} by ${p.method}${p.reference ? ` ${p.reference}` : ""}${office ? `, ${p.entry} in the books` : ""}.`}
                  </p>
                  {p.status === "approved" && office && (
                    <div className="mt-2 flex flex-wrap gap-6">
                      {covers(user, "accountant") && (
                        <details>
                          <summary className="more">Record the payment</summary>
                          <div className="mt-3 max-w-md">
                            <ActionForm action={bookAction} hidden={{ action: "pay_payout", payout_id: p.id }} submit={`${naira(gross - tax)} has been paid`}>
                              <Text label="Date paid" name="paid_on" type="date" value={today()} />
                              <BankSelect banks={banks} label="Paid from" />
                              <HowPaid />
                            </ActionForm>
                          </div>
                        </details>
                      )}
                      {director && (
                        <details>
                          <summary className="more">Cancel</summary>
                          <div className="mt-3 max-w-md">
                            <ActionForm action={bookAction} hidden={{ action: "cancel_payout", payout_id: p.id }} submit="Cancel this payment" tone="danger">
                              <Area label="Reason" name="note" />
                            </ActionForm>
                          </div>
                        </details>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {who && (
        <section>
          <h2 className="heading">Each sale in {year}</h2>
          {!entries.length && <p className="soft mt-3">No sales in {year}.</p>}
          <ul className="card-list mt-3 text-sm">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-4 py-3">
                <span>
                  <Link className="font-medium underline" href={`/staff/orders/${e.order_id}`}>{e.order_number}</Link>, {e.day}, {e.customer_name}
                  <span className="soft block">
                    {e.reversal_of ? `Taken back: ${e.reason}` : `${Number(e.rate) * 100}% of ${naira(e.base)}. ${e.state}${e.paid_on ? ` on ${e.paid_on}` : ""}.`}
                  </span>
                </span>
                <strong className="tabular-nums">{naira(e.amount)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      {director && !who && (
        <details className="card">
          <summary className="row">Change how commission works</summary>
          <div className="mt-4 max-w-xl">
            <ActionForm key={JSON.stringify(settings)} action={bookAction} hidden={{ action: "commission_settings" }} submit="Save">
              <p className="text-sm text-ink/75">This is for new sales. Every sale already made keeps the rate it was made at.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                {RATE_KEYS.map(([key, label]) => (
                  <Text key={key} label={`${label} (%)`} name={`rate_${key}`} value={String(settings.rates[key])} />
                ))}
                <Text label="Tax to keep back when paying (%)" name="withholding" value={String(settings.withholding)} hint="0 keeps nothing back. Ask your tax adviser." />
              </div>
              <label className="block text-sm font-medium">
                Worked out on
                <select className={field} name="base" defaultValue={settings.base}>
                  <option value="invoice_total">The invoice total</option>
                  <option value="net_of_tax">The invoice before VAT</option>
                </select>
              </label>
            </ActionForm>
          </div>
        </details>
      )}
    </div>
  );
}
