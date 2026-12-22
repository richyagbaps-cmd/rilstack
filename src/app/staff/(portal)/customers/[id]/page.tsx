import Link from "next/link";
import { notFound } from "next/navigation";
import { editsCustomers, getCustomer, seesCustomers } from "../../../../../lib/customers.ts";
import { db } from "../../../../../lib/db.ts";
import { STATUSES, has, naira, seesPrices, when, type Status } from "../../../../../lib/rules.ts";
import { requireUser } from "../../../../../lib/session.ts";
import { moreAction, orderFromTemplate, quickAction } from "../../../more-actions.ts";
import { ActionForm } from "../../../forms.tsx";
import { Area, Text } from "../../../order-forms.tsx";

export default async function Customer({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!seesCustomers(user)) notFound();
  const found = await getCustomer((await db()).query, (await params).id);
  if (!found) notFound();
  const { customer: c, orders, balance, templates } = found;
  const money = seesPrices(user);
  const removed = !!c.anonymized_at;
  return (
    <div className="space-y-6">
      <div>
        <Link href="/staff/customers" className="text-sm text-ink/75 hover:underline">All customers</Link>
        <h1 className="title mt-1">{c.name}</h1>
        <p className="mt-1 text-ink/75">
          {c.phone} · customer since {when(c.created_at).split(",")[0]}
          {c.deleted_at && <span className="badge ml-2 bg-peach">In the recycle bin</span>}
        </p>
      </div>

      {money && (
        <dl className="grid gap-3 sm:grid-cols-4">
          <div className="stat"><dt>Orders</dt><dd>{orders.length}</dd></div>
          <div className="stat"><dt>Total spend</dt><dd>{naira(orders.reduce((t, o) => t + Number(o.invoiced), 0))}</dd></div>
          <div className="stat"><dt>Balance owed</dt><dd className={balance ? "text-maize" : ""}>{naira(balance)}</dd></div>
          <div className="stat"><dt>Payment terms</dt><dd>{c.terms_days ? `${c.terms_days} days` : "On delivery"}</dd></div>
        </dl>
      )}

      {c.notes && <p className="rounded-xl border border-maize/40 bg-note px-5 py-3"><span className="font-semibold">Notes: </span>{c.notes}</p>}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="heading">Orders</h2>
            {money && <Link href={`/staff/customers/${c.id}/statement`} className="chip">Statement of account</Link>}
          </div>
          <ul className="mt-3 divide-y divide-line">
            {orders.map((o) => {
              const owed = Number(o.invoiced) ? Math.max(Number(o.invoiced) - Number(o.paid) + Number(o.refunded), 0) : 0;
              return (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span>
                    <Link href={`/staff/orders/${o.id}`} className="font-semibold hover:underline">{o.number}</Link>
                    <span className="ml-2 text-sm text-ink/75">{STATUSES[o.status as Status]} · {when(o.created_at)}</span>
                  </span>
                  {money && (
                    <span className="text-sm tabular-nums">
                      {Number(o.invoiced) ? naira(Number(o.invoiced)) : "Not invoiced"}
                      {owed > 0 && <span className="ml-2 font-semibold text-maize">{naira(owed)} due</span>}
                    </span>
                  )}
                </li>
              );
            })}
            {!orders.length && <li className="py-3 text-ink/60">No orders yet.</li>}
          </ul>
        </section>

        <div className="space-y-6">
          {templates.length > 0 && (
            <section className="card">
              <h2 className="heading">Saved orders</h2>
              <ul className="mt-3 space-y-3">
                {templates.map((t) => (
                  <li key={t.id} className="rounded-lg border border-line p-3">
                    <p className="font-semibold">{t.name}</p>
                    <p className="text-sm text-ink/75">
                      {(t.items as { product: string; quantity: string; unit: string }[]).map((i) => `${i.quantity} ${i.unit} ${i.product}`).join(", ")}
                    </p>
                    {t.day_of_month && <p className="text-sm text-accent">Drafted on day {t.day_of_month} of every month</p>}
                    <div className="mt-2 flex flex-wrap gap-3">
                      <ActionForm action={orderFromTemplate} hidden={{ template_id: t.id }} submit="Order this again" />
                      {has(user, "marketing_manager", "director") && (
                        <form action={quickAction}>
                          <input type="hidden" name="what" value="end_template" />
                          <input type="hidden" name="template_id" value={t.id} />
                          <button className="mt-2 text-sm text-ink/75 underline">Remove</button>
                        </form>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {editsCustomers(user) && !removed && (
            <section className="card">
              <h2 className="heading">Details</h2>
              <div className="mt-3">
                <ActionForm action={moreAction} hidden={{ what: "save_customer", customer_id: c.id }} submit="Save">
                  <Text label="Name" name="name" value={c.name} />
                  <Text label="Email (optional)" name="email" type="email" value={c.email} />
                  <Area label="Address" name="address" value={c.address} />
                  <Area label="Notes for staff" name="notes" value={c.notes} />
                  <Text label="Payment terms (days after the invoice)" name="terms_days" type="number" value={String(c.terms_days)} hint="0 means payment on delivery. Used for the overdue list." />
                  <label className="flex items-start gap-3 text-sm">
                    <input type="checkbox" name="notify" defaultChecked={c.notify} />
                    <span>Send this customer a message when their goods leave or are ready for pickup. Only tick this if they agreed.</span>
                  </label>
                </ActionForm>
              </div>
            </section>
          )}

          {has(user, "director") && !removed && (
            <section className="card space-y-4">
              <h2 className="heading">Remove</h2>
              {!c.deleted_at && (
                <ActionForm action={moreAction} hidden={{ what: "bin_customer", customer_id: c.id }} submit="Move to the recycle bin" tone="plain" />
              )}
              <details>
                <summary className="row text-sm">Remove their personal details (at their request)</summary>
                <div className="mt-3 space-y-3 text-sm">
                  <p className="text-ink/75">Their name, phone, address and notes are wiped from every order. Signed invoices and the books keep their amounts, as the law requires. This cannot be undone.</p>
                  <ActionForm action={moreAction} hidden={{ what: "anonymize_customer", customer_id: c.id }} submit="Remove personal details" tone="danger">
                    <Text label="Type REMOVE to confirm" name="confirm" />
                  </ActionForm>
                </div>
              </details>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
