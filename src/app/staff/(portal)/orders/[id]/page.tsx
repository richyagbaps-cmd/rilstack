import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { productChoices } from "../../../../../lib/catalog.ts";
import { db, type Row } from "../../../../../lib/db.ts";
import { sellers } from "../../../../../lib/people.ts";
import { ROLES, STATUSES, age, has, naira, seesPrices, sourceName, today, when, type Role, type Status } from "../../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../../lib/session.ts";
import { getOrder, nextFor } from "../../../../../lib/workflow.ts";
import { commissionOwed } from "../../../../../lib/commission.ts";
import { orderText } from "../../../../../lib/order-text.ts";
import { getSite, whatsapp } from "../../../../site-content.ts";
import { WhatsAppRecord } from "../../../whatsapp-record.tsx";
import { Initials } from "../../../drawings.tsx";
import { DocumentView } from "../../../document.tsx";
import { Progress } from "../../../progress.tsx";
import { OrderActions } from "../../../order-forms.tsx";
import { shortages } from "../../../../../lib/stock.ts";
import { PdfLink } from "../../../pieces.tsx";
import { OrderExtras, lateness } from "../../../order-extras.tsx";

export const metadata: Metadata = { title: "Order" };

const sentence = (action: string) => {
  const words = action.replaceAll("_", " ");
  return words[0].toUpperCase() + words.slice(1);
};

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ whatsapp?: string }> }) {
  const user = await requireUser();
  const database = await db();
  const found = await getOrder(database, user, (await params).id);
  if (!found) notFound();
  const { order, docs, events, payments, items, docStatus, refunded } = found;
  if (has(user, "accountant", "director")) await noteRead(user, `Opened order ${order.number}`);
  const banks = await database.query("select code, name from ops.accounts where is_bank and active order by code");
  const choices = await productChoices(database.query, seesPrices(user), (await params).id);
  const people = await sellers(database.query);
  // What this order asks for beyond the stock, shown to the director before deciding.
  const status = order.status as Status;
  const deciding = status === "item_list_review" || status === "waybill_review";
  const pending = deciding ? docs.filter((d) => d.kind === (status === "item_list_review" ? "item_list" : "waybill")).at(-1) : undefined;
  const short = pending && pending.status === "in_review" && (has(user, "director") || user.signs)
    ? await shortages(database.query, JSON.parse(pending.content).items, status === "item_list_review" ? "sell" : "supply", order.id)
    : [];
  const waiting = nextFor(order);
  const lastNote = events.findLast((e) => /_(queried|rejected)$|^returned$/.test(e.action));
  const showNote = lastNote && (docStatus === "queried" || docStatus === "rejected" || status === "returned");
  const latest = [...docs].reverse();
  const late = await lateness(database.query, order);
  // Anyone may spend their own commission on an order they placed or brought in, while something is still owed on it.
  const payable = ["items_approved", "payment_confirmed", "invoice_review", "invoice_signed", "invoice_recorded", "goods_loaded",
    "waybill_review", "waybill_signed", "dispatched", "picked_up", "completed"].includes(status) && !order.refund_request;
  let spend: { balance: number } | undefined;
  if (payable && !has(user, "director", "accountant") && (order.submitted_by === user.id || order.attributed_to === user.id)) {
    const [list] = await database.query(
      "select content from ops.documents where order_id = $1 and kind = 'item_list' and status = 'approved' order by version desc limit 1", [order.id]);
    const [paid] = await database.query("select coalesce(sum(amount_kobo), 0) as n from ops.payments where order_id = $1 and voided_at is null", [order.id]);
    const balance = (await commissionOwed(database.query, Number(today().slice(0, 4)), user.id))[0]?.owed ?? 0;
    if (list && JSON.parse(list.content).total > Number(paid.n) && balance > 0) spend = { balance };
  }

  // A copy for the company WhatsApp: the approved list where this person may see it, otherwise what was asked for.
  const approved = docs.findLast((d) => d.kind === "item_list" && d.status === "approved");
  const listed = approved ? JSON.parse(approved.content) : null;
  const text = orderText(order, listed?.items ?? items, listed && seesPrices(user) ? listed.total : null, `https://rilstack.xyz/staff/orders/${order.id}`);
  const sentBefore = events.findLast((e) => e.action === "whatsapp_sent");
  const recordHref = whatsapp((await getSite()).whatsapp, text);

  return (
    <div className="space-y-8">
      <header className="card">
        <div className="flex items-center gap-5">
        <Initials name={order.customer_name} className="h-14 w-14 text-lg" />
        <div className="min-w-0">
        <p className="text-sm font-bold text-ink/75">{order.number}</p>
        <h1 className="title break-words">{order.customer_name}</h1>
        <p className="mt-1">
          <span className={`badge ${status === "completed" ? "bg-mint" : status === "cancelled" ? "bg-peach" : "bg-sky"}`}>{STATUSES[status]}</span>
          {waiting && ` Waiting on ${ROLES[waiting.role].toLowerCase()} for ${age(order.waiting_since)}`}
          {late && <span className="badge ml-2 bg-danger/20 text-danger">Late: over {late.limit} hours at this step</span>}
        </p>
        </div>
        </div>
        <div className="mt-4">
          <PdfLink what="order" with={{ id: order.id }} />
        </div>
        {status !== "cancelled" && (
          <div className="mt-5">
            <Progress status={status} labels />
          </div>
        )}
      </header>

      {showNote && (
        <div className="rounded-xl bg-note p-5 sm:p-6">
          <p className="text-sm">
            {sentence(lastNote.action)} by {lastNote.actor_name}, {when(lastNote.created_at)}
          </p>
          <p className="mt-1 whitespace-pre-line font-medium">{lastNote.note}</p>
        </div>
      )}

      {!sentBefore && status !== "cancelled" && <WhatsAppRecord orderId={order.id} href={recordHref} sent={null} open={(await searchParams).whatsapp === "1"} />}

      <OrderActions
        key={`${status}-${docStatus}-${docs.at(-1)?.id}-${!!order.refund_request}`}
        {...{ user, order, items, docs, payments, docStatus, refunded, choices, people, short, spend }}
        banks={banks as { code: string; name: string }[]}
      />

      <section className="card">
        <h2 className="heading">Order details</h2>
        <dl className="mt-3 grid gap-4 text-sm sm:grid-cols-2">
          {[
            ["Phone", order.customer_phone],
            [order.fulfilment === "pickup" ? "Pickup" : "Delivery", order.address || "Customer collects"],
            ["Submitted by", order.source === "website" ? "The customer, on the website" : `${order.submitted_by_name} (${sourceName(order.source)})`],
            ["Sale brought by", order.attributed_to_name ?? "Nobody yet. It is chosen when the order is accepted."],
            ["Placed", when(order.created_at)],
            ["Sold on", order.sale_day],
            ["Notes", order.notes],
          ]
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label}>
                <dt className="text-ink/75">{label}</dt>
                <dd className="whitespace-pre-line break-words">{value}</dd>
              </div>
            ))}
        </dl>
        <h3 className="mt-5 font-medium">{order.items_approved_at ? "Approved items" : "Items requested"}</h3>
        <ul className="mt-2 text-sm">
          {items.map((item, i) => (
            <li key={i} className="border-b border-ink/10 py-2">
              {item.quantity} {item.unit} {item.product}
            </li>
          ))}
        </ul>
      </section>

      {latest.length > 0 && (
        <section>
          <h2 className="heading">Documents</h2>
          <div className="mt-3 space-y-3">
            {latest.map((doc: Row, i) => (
              <details key={doc.id} open={i === 0} className="card">
                <summary className="row">
                  {doc.number}, version {doc.version}
                </summary>
                <div className="mt-4 space-y-4">
                  <DocumentView doc={doc} />
                  <p className="flex gap-5">
                    <PdfLink what="doc" with={{ order: order.id, id: doc.id }} small />
                    <Link className="text-sm underline" href={`/staff/orders/${order.id}/print/${doc.id}`}>
                      Open to print
                    </Link>
                  </p>
                </div>
              </details>
            ))}
          </div>
        </section>
      )}

      {payments.length > 0 && (
        <section className="card">
          <h2 className="heading">Payments</h2>
          <ul className="mt-3 text-sm">
            {payments.map((p) => (
              <li key={p.id} className={`border-b border-ink/10 py-2 ${p.voided_at ? "text-ink/75 line-through" : ""}`}>
                {naira(Number(p.amount_kobo))} by {p.method}
                {p.reference && `, ref ${p.reference}`}, paid {p.paid_on}
                {has(user, "accountant", "director") && <> <PdfLink what="receipt" with={{ id: p.id }} label="Receipt" small /></>}
              </li>
            ))}
            {refunded > 0 && <li className="border-b border-ink/10 py-2">{naira(refunded)} refunded</li>}
          </ul>
          {has(user, "accountant", "director") && (
            <Link className="mt-3 inline-block text-sm underline" href={`/staff/finance/journal?source=${order.id}`}>
              Entries in the books
            </Link>
          )}
        </section>
      )}

      {sentBefore && <WhatsAppRecord orderId={order.id} href={recordHref} sent={`${when(sentBefore.created_at)}, by ${sentBefore.actor_name}`} />}

      <OrderExtras q={database.query} user={user} order={order} payments={payments} />

      <section className="card">
        <h2 className="heading">History</h2>
        <ol className="mt-3 text-sm">
          {[...events].reverse().map((e) => (
            <li key={e.id} className="border-b border-ink/10 py-3">
              <p>
                <span className="font-medium">{sentence(e.action)}</span> by{" "}
                {order.source === "website" && e.action === "submitted"
                  ? "the customer, on the website"
                  : e.actor_name.startsWith("system:") ? "the import of old records" : `${e.actor_name} (${ROLES[e.actor_role as Role].toLowerCase()})`}, {when(e.created_at)}
              </p>
              {e.from_status && e.from_status !== e.to_status && (
                <p className="text-ink/75">
                  {STATUSES[e.from_status as Status]} to {STATUSES[e.to_status as Status].toLowerCase()}
                </p>
              )}
              {e.note && <p className="mt-1 whitespace-pre-line break-words">{e.note}</p>}
              {e.doc_hash && (
                <p className="mt-1 text-xs text-ink/75">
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
