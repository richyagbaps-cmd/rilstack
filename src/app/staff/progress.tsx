import type { Status } from "../../lib/rules.ts";

export const STAGES = ["Order", "Items", "Payment", "Invoice", "Goods", "Delivery"];
const DONE: Record<Status, number> = {
  submitted: 0, returned: 0, accepted: 1, item_list_review: 1, items_approved: 2, payment_confirmed: 3,
  invoice_review: 3, invoice_signed: 3, invoice_recorded: 4, goods_loaded: 4, waybill_review: 4,
  waybill_signed: 4, dispatched: 5, picked_up: 5, completed: 6, cancelled: 0,
};

/** How far an order has come, as six steps. */
export function Progress({ status, labels }: { status: Status; labels?: boolean }) {
  if (status === "cancelled") return null;
  const done = DONE[status];
  return (
    <div className="print:hidden">
      <div className={`grid grid-cols-6 gap-1 ${labels ? "" : "mt-4"}`} aria-hidden="true">
        {STAGES.map((stage, i) => (
          <span key={stage} className={`h-1.5 rounded-full ${i < done ? (done === 6 ? "bg-leaf" : "bg-accent") : i === done ? "bg-accent/35" : "bg-ink/10"}`} />
        ))}
      </div>
      {labels ? (
        <ol className="mt-2 grid grid-cols-6 gap-1 text-[0.7rem] font-medium sm:text-sm">
          {STAGES.map((stage, i) => (
            <li key={stage} className={i < done ? "" : i === done ? "font-bold text-accent" : "text-ink/70"}>
              {stage}
              <span className="sr-only">{i < done ? ", done" : i === done ? ", now" : ", later"}</span>
            </li>
          ))}
        </ol>
      ) : (
        <span className="sr-only">{done} of 6 stages done</span>
      )}
    </div>
  );
}
