import type { Choice } from "../../lib/catalog.ts";
import { CustomerMatch } from "./customer-match.tsx";
import type { Row } from "../../lib/db.ts";
import {
  DOCS,
  GATES,
  ROLES,
  canCancel,
  covers,
  has,
  naira,
  rolesOf,
  today,
  type DocStatus,
  type PricedItem,
  type RequestedItem,
  type Status,
  type User,
} from "../../lib/rules.ts";
import { isTestMode } from "../../lib/test-mode.ts";
import { isMine, nextFor } from "../../lib/workflow.ts";
import { orderAction } from "./actions.ts";
import { Changes } from "./document.tsx";
import { ActionForm, ItemsEditor, field } from "./forms.tsx";
import { ALL_STATES } from "../../lib/delivery.ts";
import { SellerSelect } from "./pieces.tsx";

const deliveryOf = (order: Row) => ({ pickup: order.fulfilment === "pickup", state: order.delivery_state || "Lagos", salesRep: order.attributed_role === "marketing_officer" });

/** The director still approves what he prepares, as a step of its own. */
const toDirector = (user: User, label: string) =>
  `${label} ${has(user, "director") ? "for your approval" : "to director"}`;

export function Text({
  label,
  name,
  value = "",
  type = "text",
  hint,
  autoComplete = "off",
}: {
  label: string;
  name: string;
  value?: string;
  type?: string;
  hint?: string;
  autoComplete?: string;
}) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input className={field} name={name} type={type} defaultValue={value} autoComplete={autoComplete} />
      {hint && <span className="mt-1 block font-normal text-ink/75">{hint}</span>}
    </label>
  );
}

export function Area({ label, name, value = "" }: { label: string; name: string; value?: string }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <textarea className={field} name={name} rows={3} defaultValue={value} />
    </label>
  );
}

export function CustomerFields({ order }: { order?: Row }) {
  return (
    <>
      <CustomerMatch name={order?.customer_name} phone={order?.customer_phone} />
      <label className="block text-sm font-medium">
        Delivery or pickup
        <select className={field} name="fulfilment" defaultValue={order?.fulfilment ?? "delivery"}>
          <option value="delivery">Delivery</option>
          <option value="pickup">Customer pickup</option>
        </select>
      </label>
      <label className="block text-sm font-medium">
        Delivery state
        <select className={field} name="delivery_state" defaultValue={order?.delivery_state || "Lagos"}>
          {ALL_STATES.map((s) => (
            <option key={s.state} value={s.state}>
              {s.state === "Lagos" ? "Lagos (flat rate)" : `${s.state} (${s.capital})`}
            </option>
          ))}
        </select>
        <span className="mt-1 block font-normal text-ink/75">Sets the delivery fee on the item list. Ignored for pickup.</span>
      </label>
      <Area label="Delivery address (leave empty for pickup)" name="address" value={order?.address} />
      <Area label="Notes (optional)" name="notes" value={order?.notes} />
    </>
  );
}

function InvoiceFields({ order, content }: { order: Row; content?: Record<string, string> }) {
  return (
    <>
      <p className="text-sm text-ink/75">
        The items and total are copied from the approved item list and cannot be changed here.
      </p>
      <Text label="Bill to" name="bill_to" value={content?.bill_to ?? order.customer_name} />
      <Area label="Billing address (optional)" name="bill_address" value={content?.bill_address ?? order.address} />
      <Area label="Notes on the invoice (optional)" name="notes" value={content?.notes} />
    </>
  );
}

function WaybillFields({ order, content }: { order: Row; content?: Record<string, string> }) {
  const pickup = order.fulfilment === "pickup";
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Text label={pickup ? "Person collecting" : "Driver name"} name="person" value={content?.person} />
        <Text label="Phone" name="person_phone" type="tel" value={content?.person_phone} />
        <Text
          label={pickup ? "Vehicle number (optional)" : "Vehicle number"}
          name="vehicle"
          value={content?.vehicle}
        />
      </div>
      <Area label="Notes on the waybill (optional)" name="notes" value={content?.notes} />
    </>
  );
}

/** The forms for whatever this person can do to this order right now. */
export function OrderActions({
  user,
  order,
  items,
  docs,
  payments,
  docStatus,
  refunded,
  banks,
  choices,
  people,
  short = [],
  spend,
}: {
  short?: string[];
  /** The user's own commission, when they may use it on this order. */
  spend?: { balance: number };
  people: Row[];
  refunded: number;
  banks: Bank[];
  choices: Choice[];
  user: User;
  order: Row;
  items: RequestedItem[];
  docs: Row[];
  payments: Row[];
  docStatus: DocStatus | null;
}) {
  const status = order.status as Status;
  const waiting = nextFor(order);
  const mine = isMine(user, order);
  // The director can do anyone's step, recorded as the director.
  const director = has(user, "director");
  const standsIn = !mine && !!waiting && covers(user, waiting.role);
  const held = payments.filter((p) => !p.voided_at).reduce((sum, p) => sum + Number(p.amount_kobo), 0);
  const list = docs.findLast((d) => d.kind === "item_list" && d.status === "approved");
  const owed = list ? (JSON.parse(list.content).total as number) - held : 0;
  const accountant = covers(user, "accountant");
  const form = (action: string, extra: Record<string, string> = {}) => ({
    action: orderAction,
    hidden: { order_id: order.id as string, action, ...extra },
  });
  const step = order.refund_request ? (
    <RefundDecision {...{ order, held, form }} />
  ) : order.refund_due ? (
    <PayRefund {...{ left: held - refunded, banks, form }} />
  ) : (
    <CurrentStep {...{ user, order, items, docs, payments, docStatus, status, form, banks, choices, people, short }} />
  );

  return (
    <>
      {(mine || standsIn) && waiting && (
        <section className="card !border-accent">
          <h2 className="heading">{waiting.task}</h2>
          {!mine && (
            <p className="mt-1 text-sm text-ink/75">
              Usually done by the {ROLES[waiting.role].toLowerCase()}. If you do it, it is recorded under your name.
            </p>
          )}
          <div className="mt-4 space-y-6">{step}</div>
        </section>
      )}
      {!mine && !standsIn && waiting && (
        <section className="card">
          <button disabled className="btn bg-ink/10 text-ink/75">
            {waiting.task}
          </button>
          <p className="mt-2 text-sm text-ink/75">
            {docStatus === "in_review" && order.doc_author === user.id && user.signs
              ? "You prepared this document, so the director has to decide on it."
              : `Waiting on the ${ROLES[waiting.role].toLowerCase()}. Nothing is needed from you.`}
          </p>
        </section>
      )}
      <Amend {...{ user, order, items, docs, status, form, choices }} />
      {spend && (
        <section className="card">
          <h2 className="heading">Pay with your commission</h2>
          <p className="mt-2 text-sm text-ink/75">
            You have {naira(spend.balance)} of commission. You can use it to pay for this order now; whatever is left is paid to you at the end of the year.
          </p>
          <div className="mt-4">
            <ActionForm {...form("pay_with_commission")} submit="Pay for this order with my commission" tone="plain" />
          </div>
        </section>
      )}
      {director && !!order.attribution_locked_at && status !== "cancelled" && (
        <details className="card">
          <summary className="row">Change who brought this sale</summary>
          <div className="mt-4">
            <ActionForm key={order.attributed_to} {...form("reattribute")} submit="Change it" tone="plain">
              <p className="text-sm text-ink/75">The commission on this sale moves to the new person. Both names and your reason stay in the history.</p>
              <SellerSelect people={people} value={order.attributed_to} />
              <Area label="Reason" name="note" />
            </ActionForm>
          </div>
        </details>
      )}
      {accountant && !!order.payment_confirmed_at && status !== "cancelled" && owed > 0 && (
        <details className="card">
          <summary className="row">Record more payment ({naira(owed)} still owed)</summary>
          <div className="mt-4">
            <PaymentForm {...{ left: owed, banks, form, from: { people, seller: order.attributed_to ?? order.submitted_by } }} />
          </div>
        </details>
      )}
      {accountant && !!order.payment_confirmed_at && status !== "cancelled" &&
        payments.filter((p) => !p.voided_at && p.can_void).map((p) => <VoidPayment key={p.id} {...{ p, form }} />)}
      {accountant && !director && !order.refund_request && (status === "payment_confirmed" || status === "invoice_review") && (
        <details className="card">
          <summary className="row">Ask the director for a refund</summary>
          <div className="mt-4">
            <ActionForm {...form("request_refund")} submit="Send request" tone="plain">
              <Area label="Reason" name="note" />
            </ActionForm>
          </div>
        </details>
      )}
      {rolesOf(user).some((role) => canCancel(role, status, !!order.payment_confirmed_at)) && (
        <details className="card">
          <summary className="row">Cancel this order</summary>
          <div className="mt-4">
            {held > 0 && (
              <p className="mb-4 text-sm text-ink/75">
                The customer has paid {naira(held)}. The order then waits for the refund to be paid.
              </p>
            )}
            <ActionForm {...form("cancel")} submit="Cancel order" tone="danger">
              <Area label="Reason" name="note" />
            </ActionForm>
          </div>
        </details>
      )}
    </>
  );
}

export type Bank = { code: string; name: string };

/** A new version of something already approved or signed, sent back through its gate. */
function Amend({
  user,
  order,
  docs,
  status,
  form,
  choices,
}: {
  user: User;
  order: Row;
  docs: Row[];
  status: Status;
  form: FormProps;
  choices: Choice[];
}) {
  const able = {
    items_approved: ["marketing_manager", "item_list", "amend_items"],
    invoice_signed: ["accountant", "invoice", "amend_invoice"],
    waybill_signed: ["warehouse", "waybill", "amend_waybill"],
  } as const;
  if (!Object.hasOwn(able, status)) return null;
  const [role, kind, action] = able[status as keyof typeof able];
  const doc = docs.findLast((d) => d.kind === kind);
  if (!doc || !covers(user, role)) return null;
  const content = JSON.parse(doc.content);
  const name = DOCS[kind].toLowerCase();
  return (
    <details className="card">
      <summary className="row">Request a change to the {name}</summary>
      <div className="mt-4">
        <ActionForm {...form(action)} submit={toDirector(user, "Send new version")} tone="plain">
          <p className="text-sm text-ink/75">
            The current version stays on record. The order waits until the director decides on the new one.
          </p>
          <Area label="Reason for the change" name="note" />
          {kind === "item_list" && <ItemsEditor orderId={order.id} priced choices={choices} initial={editable(content.items)} discount={discountText(content)} delivery={deliveryOf(order)} />}
          {kind === "invoice" && <InvoiceFields order={order} content={content} />}
          {kind === "waybill" && <WaybillFields order={order} content={content} />}
        </ActionForm>
      </div>
    </details>
  );
}

const editable = (items: PricedItem[]) =>
  items.map((i) => ({
    product: i.product,
    quantity: i.quantity,
    unit: i.unit,
    price: (i.unit_price / 100).toFixed(2),
  }));

function RefundDecision({ order, held, form }: { order: Row; held: number; form: FormProps }) {
  return (
    <>
      <p>
        The accountant asks to cancel this order and refund {naira(held)}: {order.refund_request}
      </p>
      <ActionForm {...form("cancel")} submit="Approve: cancel and refund" tone="danger">
        <Area label="Note" name="note" />
      </ActionForm>
      <ActionForm {...form("decline_refund")} submit="Decline: carry on with the order" tone="plain">
        <Area label="Reason" name="note" />
      </ActionForm>
    </>
  );
}

export function BankSelect({ banks, label = "Bank or cash account", empty }: { banks: Bank[]; label?: string; empty?: string }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <select className={field} name="account" defaultValue="">
        <option value="" disabled={!empty}>
          {empty ?? "Choose"}
        </option>
        {banks.map((b) => (
          <option key={b.code} value={b.code}>
            {b.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function PayRefund({ left, banks, form }: { left: number; banks: Bank[]; form: FormProps }) {
  return (
    <ActionForm key={left} {...form("pay_refund")} submit="Refund has been paid">
      <p className="text-sm text-ink/75">Pay the customer first, then record it here.</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Text label="Amount (₦)" name="amount" value={(left / 100).toFixed(2)} />
        <BankSelect banks={banks} label="Paid from" />
        <Text label="Reference (optional)" name="reference" />
      </div>
    </ActionForm>
  );
}

function CurrentStep({
  user,
  order,
  items,
  docs,
  payments,
  docStatus,
  status,
  form,
  banks,
  choices,
  people,
  short,
}: {
  short: string[];
  user: User;
  people: Row[];
  banks: Bank[];
  choices: Choice[];
  order: Row;
  items: RequestedItem[];
  docs: Row[];
  payments: Row[];
  docStatus: DocStatus | null;
  status: Status;
  form: (action: string, extra?: Record<string, string>) => {
    action: typeof orderAction;
    hidden: Record<string, string>;
  };
}) {
  const gate = GATES[status];
  if (gate) {
    const doc = docs.filter((d) => d.kind === gate.kind).at(-1);
    if (!doc) return null;
    const name = DOCS[gate.kind].toLowerCase();
    if (docStatus === "in_review") {
      return has(user, "director") || user.signs ? (
        <Review {...{ doc, name, form, short, before: docs.filter((d) => d.kind === doc.kind).at(-2) }} />
      ) : null;
    }

    const content = JSON.parse(doc.content);
    const queried = docStatus === "queried";
    const action = { item_list: "revise_items", invoice: "revise_invoice", waybill: "revise_waybill" }[gate.kind];
    return (
      <ActionForm {...form(action)} submit={toDirector(user, queried ? "Send answer" : "Send new version")}>
        {queried && (
          <p className="text-sm text-ink/75">
            Answer the question below. If you also change the {name}, it becomes version {doc.version + 1}.
          </p>
        )}
        <Area label={queried ? "Your answer" : "What you corrected (optional)"} name="note" />
        {gate.kind === "item_list" && (
          <ItemsEditor orderId={order.id} priced choices={choices} initial={editable(content.items)} discount={discountText(content)} delivery={deliveryOf(order)} />
        )}
        {gate.kind === "invoice" && <InvoiceFields order={order} content={content} />}
        {gate.kind === "waybill" && <WaybillFields order={order} content={content} />}
      </ActionForm>
    );
  }

  switch (status) {
    case "submitted":
      return (
        <>
          <ActionForm {...form("accept_items")} submit={toDirector(user, "Accept and send item list")}>
            <div className="grid gap-8 lg:grid-cols-2">
              <div className="space-y-4">
                {order.source === "website" ? (
                  <p>
                    Ordered on the website. Call{" "}
                    <a className="font-bold underline" href={`tel:${String(order.customer_phone).replace(/[^+\d]/g, "")}`}>
                      {order.customer_phone}
                    </a>{" "}
                    to confirm the goods, the total and the delivery before you accept.
                  </p>
                ) : (
                  <p className="text-sm text-ink/75">What was submitted. Correct anything that is wrong.</p>
                )}
                <CustomerFields order={order} />
                <SellerSelect
                  people={people}
                  value={order.attributed_to}
                  locked={!!order.attributed_to && !has(user, "director")}
                  hint="Their commission comes from this. Once you accept, only the director can change it."
                />
              </div>
              <ItemsEditor orderId={order.id} priced choices={choices} initial={items} delivery={deliveryOf(order)} />
            </div>
          </ActionForm>
          {order.source !== "website" && (
            <details>
              <summary className="row">Return it instead</summary>
              <div className="mt-4">
                <ActionForm {...form("return")} submit="Return to sender" tone="plain">
                  <Area label="Reason" name="note" />
                </ActionForm>
              </div>
            </details>
          )}
        </>
      );
    case "returned":
      return (
        <ActionForm {...form("resubmit")} submit="Resubmit order">
          <CustomerFields order={order} />
          <SellerSelect people={people} value={order.attributed_to} locked={!!order.attributed_to && !has(user, "director")} />
          <ItemsEditor orderId={order.id} initial={items} choices={choices} />
        </ActionForm>
      );
    case "accepted":
      return (
        <ActionForm {...form("submit_items")} submit={toDirector(user, "Send")}>
          <ItemsEditor orderId={order.id} priced initial={items} choices={choices} delivery={deliveryOf(order)} />
        </ActionForm>
      );
    case "items_approved":
      return <Payment {...{ docs, payments, form, banks, from: has(user, "director", "accountant") ? { people, seller: order.attributed_to ?? order.submitted_by } : undefined }} />;
    case "payment_confirmed":
      return (
        <ActionForm {...form("submit_invoice")} submit={toDirector(user, "Generate invoice and send")}>
          <InvoiceFields order={order} />
        </ActionForm>
      );
    case "invoice_signed":
      return (
        <ActionForm {...form("record_invoice")} submit="Record signed invoice">
          <p className="text-sm text-ink/75">This releases the order to the warehouse.</p>
        </ActionForm>
      );
    case "invoice_recorded":
      return (
        <ActionForm {...form("load_goods")} submit="Goods are loaded">
          <GoodsList items={items} />
          <Area label="Note (optional)" name="note" />
        </ActionForm>
      );
    case "goods_loaded":
      return (
        <ActionForm {...form("submit_waybill")} submit={toDirector(user, "Send waybill")}>
          <GoodsList items={items} />
          <WaybillFields order={order} />
        </ActionForm>
      );
    case "waybill_signed":
      return (
        <ActionForm
          {...form("release")}
          submit={order.fulfilment === "pickup" ? "Customer has collected" : "Goods have left"}
        >
          <Area label="Note (optional)" name="note" />
        </ActionForm>
      );
    case "dispatched":
    case "picked_up":
      return (
        <ActionForm {...form("complete")} submit="Mark as completed">
          <Area label="Note (optional)" name="note" />
        </ActionForm>
      );
    default:
      return null;
  }
}

/** What the warehouse loads, in plain sight before pressing the button. */
function GoodsList({ items }: { items: RequestedItem[] }) {
  return (
    <div className="rounded-lg bg-pale p-4">
      <p className="text-sm font-semibold">Goods for this order</p>
      <ul className="mt-2 space-y-1 text-sm">
        {items.map((item, i) => (
          <li key={i} className="flex justify-between gap-4">
            <span>{item.product}</span>
            <span className="font-semibold tabular-nums">{item.quantity} {item.unit}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

type FormProps = Parameters<typeof CurrentStep>[0]["form"];

function Review({ doc, name, form, before, short = [] }: { doc: Row; name: string; form: FormProps; before?: Row; short?: string[] }) {
  const on = { document_id: doc.id as string, hash: doc.hash as string };
  const sell = doc.kind === "item_list";
  const override = short.length > 0 && (
    <div className="rounded-lg border border-danger/40 bg-danger/10 p-4 text-sm">
      <p className="font-semibold text-danger">Not enough stock {sell ? "to sell this" : "in the store to supply this"}</p>
      <ul className="mt-1 list-disc pl-5">
        {short.map((s) => <li key={s}>{s}</li>)}
      </ul>
      <p className="mt-2">
        {sell
          ? "Approving means selling from stock that is still to come. The decision is written in the order history under your name."
          : "Signing takes the store below zero until the goods are counted or received. The decision is written in the order history under your name."}
      </p>
      <label className="mt-3 flex items-center gap-2 font-medium">
        <input type="checkbox" name="override" required className="h-4 w-4" />
        {sell ? "Approve the sale anyway" : "Supply anyway"}
      </label>
    </div>
  );
  return (
    <>
      <p className="text-sm text-ink/75">
        You are deciding on {doc.number}, version {doc.version}, shown below.
      </p>
      {before && <Changes before={before} after={doc} />}
      {doc.kind === "item_list" ? (
        <ActionForm {...form("approve", on)} submit="Approve item list">{override}</ActionForm>
      ) : (
        <ActionForm {...form("sign", on)} submit={`Sign ${name}`}>
          {override}
          <Text
            label={isTestMode() ? "Access code" : "Your password"}
            name="password"
            type="password"
            autoComplete="current-password"
            hint="Needed for every signature. A signed document cannot be changed."
          />
        </ActionForm>
      )}
      <details>
        <summary className="row">Ask a question</summary>
        <div className="mt-4">
          <ActionForm {...form("query", on)} submit="Send question" tone="plain">
            <Area label="Question" name="note" />
          </ActionForm>
        </div>
      </details>
      <details>
        <summary className="row">Reject</summary>
        <div className="mt-4">
          <ActionForm {...form("reject", on)} submit={`Reject ${name}`} tone="danger">
            <Area label="Reason" name="note" />
          </ActionForm>
        </div>
      </details>
    </>
  );
}

function VoidPayment({ p, form }: { p: Row; form: FormProps }) {
  return (
    <details>
      <summary className="cursor-pointer text-sm">
        Void {naira(Number(p.amount_kobo))} by {p.method}
        {p.reference && `, ref ${p.reference}`}
      </summary>
      <div className="mt-4">
        <ActionForm {...form("void_payment", { payment_id: p.id })} submit="Void this entry" tone="danger">
          <Area label="Reason" name="note" />
        </ActionForm>
      </div>
    </details>
  );
}

/** Whose commission can pay for an order. The director and the accountant get this. */
type Earners = { people: Row[]; seller: string };

function PaymentForm({ left, banks, form, from }: { left: number; banks: Bank[]; form: FormProps; from?: Earners }) {
  return (
    <ActionForm key={left} {...form("record_payment")} submit="Record payment">
      <div className="grid gap-4 sm:grid-cols-2">
        <Text label="Amount (₦)" name="amount" value={left > 0 ? (left / 100).toFixed(2) : ""} />
        <label className="block text-sm font-medium">
          Method
          <select className={field} name="method" defaultValue="transfer">
            <option value="transfer">Transfer</option>
            <option value="pos">POS</option>
            <option value="cash">Cash</option>
            <option value="cheque">Cheque</option>
            {from && <option value="commission">Commission</option>}
          </select>
        </label>
        {from && (
          <label className="block text-sm font-medium">
            Whose commission
            <select className={field} name="commission_from" defaultValue={from.people.some((p) => p.id === from.seller) ? from.seller : ""}>
              <option value="">The person who brought this sale</option>
              {from.people.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <span className="mt-1 block font-normal text-ink/75">Only for Commission. It comes off what they are owed.</span>
          </label>
        )}
        <Text label="Reference number" name="reference" hint="Optional for cash and commission. The cheque number for a cheque." />
        <Text label="Date paid" name="paid_on" type="date" value={today()} />
        <BankSelect banks={banks} label="Paid into" empty="Usual account for this method" />
      </div>
    </ActionForm>
  );
}

function Payment({ docs, payments, form, banks, from }: { docs: Row[]; payments: Row[]; form: FormProps; banks: Bank[]; from?: Earners }) {
  const list = docs.findLast((d) => d.kind === "item_list" && d.status === "approved");
  const total = list ? (JSON.parse(list.content).total as number) : 0;
  const valid = payments.filter((p) => !p.voided_at);
  const paid = valid.reduce((sum, p) => sum + Number(p.amount_kobo), 0);
  const left = total - paid;
  return (
    <>
      <dl className="grid grid-cols-3 gap-4 text-sm">
        {[
          ["Approved total", naira(total)],
          ["Recorded", naira(paid)],
          left < 0 ? ["Overpaid by", naira(-left)] : ["Still to record", naira(left)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-ink/75">{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {left === 0 && <ActionForm {...form("confirm_payment")} submit="Confirm payment" />}
      {left !== 0 && paid > 0 && (
        <details>
          <summary className="row">Go ahead with a different amount</summary>
          <div className="mt-4">
            <ActionForm {...form("confirm_payment")} submit={`Confirm ${naira(paid)} instead of ${naira(total)}`} tone="plain">
              <p className="text-sm text-ink/75">
                {left > 0
                  ? "The rest stays owed by the customer, and you can record it later."
                  : "The extra stays on the books as money held for the customer."}
              </p>
              <Area label="Why the amount is different" name="note" />
            </ActionForm>
          </div>
        </details>
      )}
      {left > 0 && <PaymentForm {...{ left, banks, form, from }} />}
      {valid.map((p) => (
        <VoidPayment key={p.id} {...{ p, form }} />
      ))}
    </>
  );
}

/** The discount on a saved list, as it would be typed again. */
function discountText(content: { discount?: { label: string; amount: number } }) {
  if (!content.discount) return "";
  return content.discount.label.match(/[\d.]+%/)?.[0] ?? String(content.discount.amount / 100);
}
