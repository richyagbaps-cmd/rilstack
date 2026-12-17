import Link from "next/link";
import type { Row } from "../../lib/db.ts";
import { DOCS, ROLES, SOURCES, STATUSES, age, naira, type DocKind, type Status } from "../../lib/rules.ts";
import { nextFor } from "../../lib/workflow.ts";

const OLD = 24 * 3_600_000;

export function OrderList({ orders, empty, mine }: { orders: Row[]; empty: string; mine?: boolean }) {
  if (!orders.length) return <p className="mt-3 text-slate-600">{empty}</p>;
  return (
    <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
      {orders.map((o) => {
        const next = nextFor(o);
        const late = next && Date.now() - new Date(o.waiting_since).getTime() > OLD;
        const review = o.doc_status === "in_review" && !o.refund_request;
        return (
          <li key={o.id}>
            <Link
              href={`/staff/orders/${o.id}`}
              className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-2 py-3 hover:bg-slate-50"
            >
              <span>
                <span className="font-semibold">{o.customer_name}</span>
                {o.total !== null && <span className="ml-2 tabular-nums">{naira(o.total)}</span>}
                <span className="block text-sm text-slate-600">
                  {o.number}, {o.item_count === 1 ? "1 item" : `${o.item_count} items`},{" "}
                  {o.fulfilment === "pickup" ? "pickup" : "delivery"}, from {o.submitted_by_name} (
                  {ROLES[SOURCES[o.source]].toLowerCase()})
                </span>
                {mine && review && (
                  <span className="block text-sm text-slate-600">
                    {DOCS[o.doc_kind as DocKind]} prepared by {o.doc_author_name}, version {o.doc_version}
                    {o.doc_version > 1 && " (revised)"}
                  </span>
                )}
              </span>
              <span className="text-sm">
                {!next
                  ? STATUSES[o.status as Status]
                  : mine
                    ? next.task
                    : `${STATUSES[o.status as Status]}, waiting on ${ROLES[next.role].toLowerCase()}`}
                {next && (
                  <span className={late ? "ml-3 font-semibold text-red-800" : "ml-3 text-slate-600"}>
                    {age(o.waiting_since)}
                  </span>
                )}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
