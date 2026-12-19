import Link from "next/link";
import type { Row } from "../../lib/db.ts";
import { DOCS, ROLES, STATUSES, age, naira, sourceName, type DocKind, type Status } from "../../lib/rules.ts";
import { nextFor } from "../../lib/workflow.ts";
import { Avatar } from "../stickers.tsx";
import { Progress } from "./progress.tsx";

const OLD = 24 * 3_600_000;

export function OrderList({ orders, empty, mine, team }: { orders: Row[]; empty: string; mine?: boolean; team?: boolean }) {
  if (!orders.length) return <p className="soft mt-3">{empty}</p>;
  return (
    <ul className="mt-4 grid gap-4 md:grid-cols-2">
      {orders.map((o) => {
        const next = nextFor(o);
        const late = next && Date.now() - new Date(o.waiting_since).getTime() > OLD;
        const review = o.doc_status === "in_review" && !o.refund_request;
        return (
          <li key={o.id} className="min-w-0">
            <Link
              href={`/staff/orders/${o.id}`}
              className="card scene flex h-full flex-col justify-between gap-5 transition-transform duration-200 hover:-translate-y-1 active:scale-[0.98]"
            >
              <span className="flex gap-4">
                <Avatar name={o.customer_name} className="h-14 w-14" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <span className="min-w-0 break-words text-lg font-bold leading-tight">{o.customer_name}</span>
                    {o.total !== null && <span className="font-bold tabular-nums">{naira(o.total)}</span>}
                  </span>
                  <span className="soft mt-1 block text-sm">
                    {o.number}, {o.item_count === 1 ? "1 item" : `${o.item_count} items`},{" "}
                    {o.fulfilment === "pickup" ? "pickup" : "delivery"}, from{" "}
                    {o.source === "website" ? "the website" : `${o.submitted_by_name} (${sourceName(o.source)})`}
                    {o.attributed_to_name && o.attributed_to !== o.submitted_by && `, sold by ${o.attributed_to_name}`}
                  </span>
                  {mine && review && (
                    <span className="soft mt-1 block text-sm">
                      {DOCS[o.doc_kind as DocKind]} prepared by {o.doc_author_name}, version {o.doc_version}
                      {o.doc_version > 1 && " (revised)"}
                    </span>
                  )}
                </span>
              </span>
              <span className="block">
                <span className="flex flex-wrap items-center gap-2 text-sm">
                  <span className={`rounded-full px-3 py-1 font-bold ${mine ? "bg-maize" : o.status === "completed" ? "bg-mint" : o.status === "cancelled" ? "bg-peach" : "bg-[#e3f3fd]"}`}>
                    {next && (mine || team) ? next.task : STATUSES[o.status as Status]}
                  </span>
                  {next && !mine && <span className="soft">with the {ROLES[next.role].toLowerCase()}</span>}
                  {next && (
                    <span className={late ? "rounded-full bg-tomato px-3 py-1 font-bold" : "soft"}>
                      {age(o.waiting_since)}
                    </span>
                  )}
                </span>
                {next && <Progress status={o.status as Status} />}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
