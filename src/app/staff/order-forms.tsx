import type { Row } from "../../lib/db.ts";
import {
  DOCS,
  GATES,
  canCancel,
  naira,
  today,
  waitingOn,
  type DocStatus,
  type PricedItem,
  type RequestedItem,
  type Status,
  type User,
} from "../../lib/rules.ts";
import { isTestMode } from "../../lib/test-mode.ts";
import { orderAction } from "./actions.ts";
import { ActionForm, ItemsEditor, field } from "./forms.tsx";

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
      {hint && <span className="mt-1 block font-normal text-slate-600">{hint}</span>}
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
      <div className="grid gap-4 sm:grid-cols-2">
        <Text label="Customer name" name="customer_name" value={order?.customer_name} />
        <Text label="Customer phone" name="customer_phone" type="tel" value={order?.customer_phone} />
      </div>
      <label className="block text-sm font-medium">
        Delivery or pickup
        <select className={field} name="fulfilment" defaultValue={order?.fulfilment ?? "delivery"}>
          <option value="delivery">Delivery</option>
          <option value="pickup">Customer pickup</option>
        </select>
      </label>
      <Area label="Delivery address (leave empty for pickup)" name="address" value={order?.address} />
      <Area label="Notes (optional)" name="notes" value={order?.notes} />
    </>
  );
}

function InvoiceFields({ order, content }: { order: Row; content?: Record<string, string> }) {
  return (
    <>
      <p className="text-sm text-slate-600">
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
}: {
  user: User;
  order: Row;
  items: RequestedItem[];
  docs: Row[];
  payments: Row[];
  docStatus: DocStatus | null;
}) {
  const status = order.status as Status;
  const waiting = waitingOn(status, docStatus, order.source, order.fulfilment);
  const mine =
    waiting?.role === user.role && (status !== "returned" || order.submitted_by === user.id);
  const form = (action: string, extra: Record<string, string> = {}) => ({
    action: orderAction,
    hidden: { order_id: order.id as string, action, ...extra },
  });

  return (
    <>
      {mine && (
        <section className="rounded-lg border-2 border-[#1b3f5f] p-5">
          <h2 className="mb-4 text-lg font-semibold">{waiting.task}</h2>
          <div className="space-y-6">
            <CurrentStep {...{ order, items, docs, payments, docStatus, status, form }} />
          </div>
        </section>
      )}
      {canCancel(user.role, status, !!order.payment_confirmed_at) && (
        <details className="rounded-lg border border-slate-300 p-5">
          <summary className="cursor-pointer font-medium">Cancel this order</summary>
          <div className="mt-4">
            {payments.some((p) => !p.voided_at) && (
              <p className="mb-4 text-sm text-slate-600">
                Payments recorded on this order stay on record. Any refund has to be handled separately.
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

function CurrentStep({
  order,
  items,
  docs,
  payments,
  docStatus,
  status,
  form,
}: {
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
    if (docStatus === "in_review") return <Review {...{ doc, name, form }} />;

    const content = JSON.parse(doc.content);
    const queried = docStatus === "queried";
    const action = { item_list: "revise_items", invoice: "revise_invoice", waybill: "revise_waybill" }[gate.kind];
    return (
      <ActionForm {...form(action)} submit={queried ? "Send answer to director" : "Send new version to director"}>
        {queried && (
          <p className="text-sm text-slate-600">
            Answer the question below. If you also change the {name}, it becomes version {doc.version + 1}.
          </p>
        )}
        <Area label={queried ? "Your answer" : "What you corrected (optional)"} name="note" />
        {gate.kind === "item_list" && (
          <ItemsEditor
            priced
            initial={(content.items as PricedItem[]).map((i) => ({
              product: i.product,
              quantity: i.quantity,
              unit: i.unit,
              price: (i.unit_price / 100).toFixed(2),
            }))}
          />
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
          <ActionForm {...form("accept")} submit="Accept order">
            <p className="text-sm text-slate-600">
              Correct anything that is wrong before accepting. You set the items and prices in the next step.
            </p>
            <CustomerFields order={order} />
          </ActionForm>
          <details>
            <summary className="cursor-pointer font-medium">Return it instead</summary>
            <div className="mt-4">
              <ActionForm {...form("return")} submit="Return to sender" tone="plain">
                <Area label="Reason" name="note" />
              </ActionForm>
            </div>
          </details>
        </>
      );
    case "returned":
      return (
        <ActionForm {...form("resubmit")} submit="Resubmit order">
          <CustomerFields order={order} />
          <ItemsEditor initial={items} />
        </ActionForm>
      );
    case "accepted":
      return (
        <ActionForm {...form("submit_items")} submit="Send to director">
          <ItemsEditor priced initial={items} />
        </ActionForm>
      );
    case "items_approved":
      return <Payment {...{ docs, payments, form }} />;
    case "payment_confirmed":
      return (
        <ActionForm {...form("submit_invoice")} submit="Generate invoice and send to director">
          <InvoiceFields order={order} />
        </ActionForm>
      );
    case "invoice_signed":
      return (
        <ActionForm {...form("record_invoice")} submit="Record signed invoice">
          <p className="text-sm text-slate-600">This releases the order to the warehouse.</p>
        </ActionForm>
      );
    case "invoice_recorded":
      return (
        <ActionForm {...form("load_goods")} submit="Goods are loaded">
          <Area label="Note (optional)" name="note" />
        </ActionForm>
      );
    case "goods_loaded":
      return (
        <ActionForm {...form("submit_waybill")} submit="Send waybill to director">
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

type FormProps = Parameters<typeof CurrentStep>[0]["form"];

function Review({ doc, name, form }: { doc: Row; name: string; form: FormProps }) {
  const on = { document_id: doc.id as string, hash: doc.hash as string };
  return (
    <>
      <p className="text-sm text-slate-600">
        You are deciding on {doc.number}, version {doc.version}, shown below.
      </p>
      {doc.kind === "item_list" ? (
        <ActionForm {...form("approve", on)} submit="Approve item list" />
      ) : (
        <ActionForm {...form("sign", on)} submit={`Sign ${name}`}>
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
        <summary className="cursor-pointer font-medium">Ask a question</summary>
        <div className="mt-4">
          <ActionForm {...form("query", on)} submit="Send question" tone="plain">
            <Area label="Question" name="note" />
          </ActionForm>
        </div>
      </details>
      <details>
        <summary className="cursor-pointer font-medium">Reject</summary>
        <div className="mt-4">
          <ActionForm {...form("reject", on)} submit={`Reject ${name}`} tone="danger">
            <Area label="Reason" name="note" />
          </ActionForm>
        </div>
      </details>
    </>
  );
}

function Payment({ docs, payments, form }: { docs: Row[]; payments: Row[]; form: FormProps }) {
  const list = docs.find((d) => d.kind === "item_list" && d.status === "approved");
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
            <dt className="text-slate-600">{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {left === 0 && <ActionForm {...form("confirm_payment")} submit="Confirm payment" />}
      {left < 0 && (
        <p className="text-sm text-red-800">
          More has been recorded than was approved. Void the wrong entry before confirming.
        </p>
      )}
      {left > 0 && (
        <ActionForm key={valid.length} {...form("record_payment")} submit="Record payment">
          <div className="grid gap-4 sm:grid-cols-2">
            <Text label="Amount (₦)" name="amount" value={(left / 100).toFixed(2)} />
            <label className="block text-sm font-medium">
              Method
              <select className={field} name="method" defaultValue="transfer">
                <option value="transfer">Transfer</option>
                <option value="pos">POS</option>
                <option value="cash">Cash</option>
              </select>
            </label>
            <Text label="Reference number" name="reference" hint="Optional for cash." />
            <Text label="Date paid" name="paid_on" type="date" value={today()} />
          </div>
        </ActionForm>
      )}
      {valid.map((p) => (
        <details key={p.id}>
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
      ))}
    </>
  );
}
