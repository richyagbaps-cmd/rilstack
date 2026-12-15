import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db, type Row } from "../../../../../lib/db.ts";
import { ROLES, STATUSES, age, naira, waitingOn, when, type Role, type Status } from "../../../../../lib/rules.ts";
import { requireUser } from "../../../../../lib/session.ts";
import { getOrder } from "../../../../../lib/workflow.ts";
import { DocumentView } from "../../../document.tsx";
import { OrderActions } from "../../../order-forms.tsx";

export const metadata: Metadata = { title: "Order" };

const sentence = (action: string) => {
  const words = action.replaceAll("_", " ");
  return words[0].toUpperCase() + words.slice(1);
};

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const found = await getOrder(await db(), user, (await params).id);
  if (!found) notFound();
  const { order, docs, events, payments, items, docStatus } = found;
  const status = order.status as Status;
  const waiting = waitingOn(status, docStatus, order.source, order.fulfilment);
  const lastNote = events.findLast((e) => /_(queried|rejected)$|^returned$/.test(e.action));
  const showNote = lastNote && (docStatus === "queried" || docStatus === "rejected" || status === "returned");
  const latest = [...docs].reverse();

  return (
    <div className="space-y-8">
      <header>
        <p className="text-sm text-slate-600">{order.number}</p>
        <h1 className="text-2xl font-bold">{order.customer_name}</h1>
        <p className="mt-1">
          {STATUSES[status]}
          {waiting && `, waiting on ${ROLES[waiting.role].toLowerCase()} for ${age(order.waiting_since)}`}
        </p>
      </header>

      {showNote && (
        <div className="rounded-lg bg-amber-50 p-5 text-amber-950">
          <p className="text-sm">
            {sentence(lastNote.action)} by {lastNote.actor_name}, {when(lastNote.created_at)}
          </p>
          <p className="mt-1 whitespace-pre-line font-medium">{lastNote.note}</p>
        </div>
      )}

      <OrderActions
        key={`${status}-${docStatus}-${docs.at(-1)?.id}`}
        {...{ user, order, items, docs, payments, docStatus }}
      />

      <section>
        <h2 className="text-lg font-semibold">Order details</h2>
        <dl className="mt-3 grid gap-4 text-sm sm:grid-cols-2">
          {[
            ["Phone", order.customer_phone],
            [order.fulfilment === "pickup" ? "Pickup" : "Delivery", order.address || "Customer collects"],
            ["Submitted by", `${order.submitted_by_name} (${order.source === "officer" ? "marketing officer" : "field marketer"})`],
            ["Placed", when(order.created_at)],
            ["Notes", order.notes],
          ]
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label}>
                <dt className="text-slate-600">{label}</dt>
                <dd className="whitespace-pre-line break-words">{value}</dd>
              </div>
            ))}
        </dl>
        <h3 className="mt-5 font-medium">{order.items_approved_at ? "Approved items" : "Items requested"}</h3>
        <ul className="mt-2 text-sm">
          {items.map((item, i) => (
            <li key={i} className="border-b border-slate-200 py-2">
              {item.quantity} {item.unit} {item.product}
            </li>
          ))}
        </ul>
      </section>

      {latest.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold">Documents</h2>
          <div className="mt-3 space-y-3">
            {latest.map((doc: Row, i) => (
              <details key={doc.id} open={i === 0} className="rounded-lg border border-slate-300 p-5">
                <summary className="cursor-pointer text-sm font-medium">
                  {doc.number}, version {doc.version}
                </summary>
                <div className="mt-4 space-y-4">
                  <DocumentView doc={doc} />
                  <Link className="text-sm underline" href={`/staff/orders/${order.id}/print/${doc.id}`}>
                    Open to print
                  </Link>
                </div>
              </details>
            ))}
          </div>
        </section>
      )}

      {payments.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold">Payments</h2>
          <ul className="mt-3 text-sm">
            {payments.map((p) => (
              <li key={p.id} className={`border-b border-slate-200 py-2 ${p.voided_at ? "text-slate-600 line-through" : ""}`}>
                {naira(Number(p.amount_kobo))} by {p.method}
                {p.reference && `, ref ${p.reference}`}, paid {p.paid_on}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="text-lg font-semibold">History</h2>
        <ol className="mt-3 text-sm">
          {[...events].reverse().map((e) => (
            <li key={e.id} className="border-b border-slate-200 py-3">
              <p>
                <span className="font-medium">{sentence(e.action)}</span> by {e.actor_name} (
                {ROLES[e.actor_role as Role].toLowerCase()}), {when(e.created_at)}
              </p>
              {e.from_status && e.from_status !== e.to_status && (
                <p className="text-slate-600">
                  {STATUSES[e.from_status as Status]} to {STATUSES[e.to_status as Status].toLowerCase()}
                </p>
              )}
              {e.note && <p className="mt-1 whitespace-pre-line break-words">{e.note}</p>}
              {e.doc_hash && (
                <p className="mt-1 text-xs text-slate-600">
                  Version {e.doc_version}, hash {e.doc_hash.slice(0, 16)}
                </p>
              )}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
