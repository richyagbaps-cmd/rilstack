import type { Status } from "../../lib/rules.ts";
import { Truck } from "../stickers.tsx";

export const STAGES = ["Order", "Items", "Payment", "Invoice", "Goods", "Delivery"];
const DONE: Record<Status, number> = {
  submitted: 0, returned: 0, accepted: 1, item_list_review: 1, items_approved: 2, payment_confirmed: 3,
  invoice_review: 3, invoice_signed: 3, invoice_recorded: 4, goods_loaded: 4, waybill_review: 4,
  waybill_signed: 4, dispatched: 5, picked_up: 5, completed: 6, cancelled: 0,
};

/** How far an order has come, with a truck at the front. */
export function Progress({ status, labels }: { status: Status; labels?: boolean }) {
  if (status === "cancelled") return null;
  const done = DONE[status];
  const share = (done / STAGES.length) * 100;
  return (
    <div className="print:hidden">
      <div className="relative pt-7">
        <div className="h-3 overflow-hidden rounded-full bg-ink/10">
          <div className={`h-full rounded-full ${done === 6 ? "bg-leaf" : "bg-maize"}`} style={{ width: `${share}%` }} />
        </div>
        <div className="absolute bottom-1.5 w-14" style={{ left: `clamp(0px, calc(${share}% - 1.75rem), calc(100% - 3.5rem))` }}>
          <Truck />
        </div>
      </div>
      {labels ? (
        <ol className="mt-3 grid grid-cols-6 text-center text-[0.7rem] font-bold sm:text-sm">
          {STAGES.map((stage, i) => (
            <li key={stage} className={i < done ? "" : i === done ? "text-[#b32c0e]" : "font-medium text-ink/70"}>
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
