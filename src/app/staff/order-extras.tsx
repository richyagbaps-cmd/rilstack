import Link from "next/link";
import { controls } from "../../lib/controls.ts";
import type { Query, Row } from "../../lib/db.ts";
import { ROLES, has, naira, seesPrices, when, type Role, type Status, type User } from "../../lib/rules.ts";
import { moreAction, uploadPaymentProof } from "./more-actions.ts";
import { ActionForm } from "./forms.tsx";
import { BankSelect, Text } from "./order-forms.tsx";
import { ProofUpload, ReturnInputs } from "./uploads.tsx";

/** How late an order is at its step, or null when it is within the director's limit. */
export async function lateness(q: Query, order: Row) {
  const { sla_hours } = await controls(q);
  const limit = sla_hours[order.status as Status];
  if (!limit) return null;
  const hours = (Date.now() - new Date(order.waiting_since).getTime()) / 3_600_000;
  return hours > limit ? { hours: Math.floor(hours), limit } : null;
}

/** WhatsApp, with the message ready, for customers who agreed to hear from us. */
const whatsapp = (phone: string, text: string) => {
  const digits = phone.replace(/\D/g, "");
  const number = digits.startsWith("0") ? `234${digits.slice(1)}` : digits;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
};

export async function OrderExtras({ q, user, order, payments }: { q: Query; user: User; order: Row; payments: Row[] }) {
  const [messages, [customer], returns, scans, banks, [list]] = await Promise.all([
    q("select * from ops.order_messages where order_id = $1 order by id", [order.id]),
    q("select id, name, notes, notify, terms_days from ops.customers where id = $1", [order.customer_id]),
    q("select r.*, u.name as by from ops.returns r join ops.users u on u.id = r.created_by where r.order_id = $1 order by r.created_at", [order.id]),
    q(`select s.stage, s.name, s.created_at, s.ip from ops.delivery_scans s join ops.documents d on d.id = s.document_id
       where d.order_id = $1 order by s.id`, [order.id]),
    q("select code, name from ops.accounts where is_bank and active order by code"),
    q("select content from ops.documents where order_id = $1 and kind = 'item_list' and status = 'approved' order by version desc limit 1", [order.id]),
  ]);
  const money = seesPrices(user);
  const left = ["dispatched", "picked_up", "completed"].includes(order.status);
  const proofs = has(user, "accountant", "director") ? payments.filter((p) => !p.voided_at && p.method === "transfer") : [];
  const ready = order.status === "picked_up" || order.status === "dispatched" || order.status === "waybill_signed";
  return (
    <>
      {customer && (has(user, "marketing_manager", "accountant", "director") || user.signs) && (
        <section className="card flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-ink/70">Customer record</p>
            <Link href={`/staff/customers/${customer.id}`} className="font-semibold hover:underline">{customer.name}</Link>
            {customer.notes && <p className="mt-1 text-sm"><span className="font-semibold text-maize">Note:</span> {customer.notes}</p>}
          </div>
          <div className="flex flex-wrap gap-3">
            {customer.notify && ready && (
              <a className="chip" target="_blank" rel="noreferrer"
                href={whatsapp(order.customer_phone, order.fulfilment === "pickup"
                  ? `Hello ${order.customer_name}, your order ${order.number} from Rick Investments is ready for pickup.`
                  : `Hello ${order.customer_name}, your order ${order.number} from Rick Investments is on its way.`)}>
                Message the customer on WhatsApp
              </a>
            )}
            {has(user, "marketing_manager", "director") && (
              <details className="relative">
                <summary className="more">Save for reuse</summary>
                <div className="absolute right-0 z-10 mt-2 w-72 rounded-xl border border-line bg-surface p-4 shadow-xl">
                  <ActionForm action={moreAction} hidden={{ what: "save_template", order_id: order.id, done: "Saved. Find it on the customer's page." }} submit="Save">
                    <Text label="Name" name="name" value={`${order.customer_name}, usual order`} />
                    <Text label="Draft it again every month on day (optional)" name="day_of_month" type="number" hint="1 to 28. The marketing manager reviews it before it goes anywhere." />
                  </ActionForm>
                </div>
              </details>
            )}
          </div>
        </section>
      )}

      {proofs.length > 0 && (
        <section className="card">
          <h2 className="heading">Proof of transfer</h2>
          <ul className="mt-3 space-y-4">
            {proofs.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 text-sm">
                <span>{naira(Number(p.amount_kobo))}, ref {p.reference || "none"}, {p.paid_on}</span>
                {p.has_proof
                  ? <a className="font-semibold text-accent underline" href={`/staff/proof/${p.id}`} target="_blank" rel="noreferrer">See the proof</a>
                  : <ProofUpload action={uploadPaymentProof} paymentId={p.id} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      {scans.length > 0 && (
        <section className="card">
          <h2 className="heading">Proof of delivery</h2>
          <ul className="mt-3 divide-y divide-line text-sm">
            {scans.map((s, i) => (
              <li key={i} className="py-2">
                <b>{s.stage === "dispatched" ? "Left the store" : "Received"}</b>, scanned by {s.name || "someone"} on {when(s.created_at)}
                <span className="text-ink/60"> ({s.ip})</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(returns.length > 0 || (left && has(user, "accountant", "director"))) && (
        <section className="card space-y-4">
          <h2 className="heading">Returns</h2>
          {returns.map((r) => (
            <div key={r.id} className="rounded-lg border border-line p-3 text-sm">
              <p className="font-semibold">{r.number}, {r.mode === "restock" ? "back into stock" : "written off"}, by {r.by} on {when(r.created_at)}</p>
              <p>{(r.items as Row[]).map((i) => `${i.quantity} ${i.unit} ${i.product}`).join(", ")}</p>
              {money && <p>Credit {naira(Number(r.credit_kobo))}, refunded {naira(Number(r.refund_kobo))}</p>}
              <p className="text-ink/70">{r.reason}</p>
            </div>
          ))}
          {left && has(user, "accountant", "director") && list && (
            <details>
              <summary className="more">Record goods brought back</summary>
              <div className="mt-4">
                <ActionForm action={moreAction} hidden={{ what: "record_return", order_id: order.id, done: "Return recorded." }} submit="Record the return">
                  <ReturnLines items={JSON.parse(list.content).items} />
                  <fieldset className="space-y-2 text-sm">
                    <label className="flex items-center gap-2"><input type="radio" name="mode" value="restock" defaultChecked /> Good condition: back into stock</label>
                    <label className="flex items-center gap-2"><input type="radio" name="mode" value="write_off" /> Damaged: write off</label>
                  </fieldset>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Text label="Credit for the goods (₦)" name="credit" hint="Taken off what the customer owes. Commission comes back in the same share." />
                    <Text label="Money paid back now (₦, optional)" name="refund" />
                  </div>
                  <BankSelect banks={banks as { code: string; name: string }[]} label="Paid back from" empty="Not paid back now" />
                  <Text label="Reason" name="reason" />
                </ActionForm>
              </div>
            </details>
          )}
        </section>
      )}

      <section id="messages" className="card scroll-mt-24">
        <h2 className="heading">Messages</h2>
        <p className="mt-1 text-sm text-ink/70">Everyone working on this order can read these. They stay in the record.</p>
        <ul className="mt-4 space-y-3">
          {messages.map((m) => {
            const mine = m.user_id === user.id;
            return (
              <li key={m.id} className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm ${mine ? "ml-auto bg-accent/25" : "bg-pale"}`}>
                <p className="text-xs text-ink/70">{m.user_name} ({ROLES[m.role as Role]?.toLowerCase() ?? m.role}), {when(m.created_at)}</p>
                <p className="mt-0.5 whitespace-pre-line break-words">{m.body}</p>
              </li>
            );
          })}
          {!messages.length && <li className="text-sm text-ink/60">No messages yet.</li>}
        </ul>
        <div className="mt-4">
          <ActionForm action={moreAction} hidden={{ what: "message", order_id: order.id, done: "Sent." }} submit="Send">
            <label className="block text-sm font-medium">
              Write a message
              <textarea name="body" rows={2} className="mt-1 w-full rounded-lg border border-ink/45 bg-surface px-3.5 py-2.5" />
            </label>
          </ActionForm>
        </div>
      </section>
    </>
  );
}

function ReturnLines({ items }: { items: Row[] }) {
  return <ReturnInputs items={items.map((i) => ({ product: String(i.product), quantity: String(i.quantity), unit: String(i.unit) }))} />;
}

