import Link from "next/link";
import { db, type Row } from "../../../lib/db.ts";
import { ROLES, STATUSES, age, waitingOn, type Status } from "../../../lib/rules.ts";
import { requireUser } from "../../../lib/session.ts";
import { listOrders } from "../../../lib/workflow.ts";

const OLD = 24 * 3_600_000;

function Orders({ orders, empty, mine }: { orders: Row[]; empty: string; mine?: boolean }) {
  if (!orders.length) return <p className="mt-3 text-slate-600">{empty}</p>;
  return (
    <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
      {orders.map((o) => {
        const next = waitingOn(o.status, o.doc_status, o.source, o.fulfilment);
        const late = next && Date.now() - new Date(o.waiting_since).getTime() > OLD;
        return (
          <li key={o.id}>
            <Link
              href={`/staff/orders/${o.id}`}
              className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-2 py-3 hover:bg-slate-50"
            >
              <span>
                <span className="font-semibold">{o.customer_name}</span>{" "}
                <span className="text-sm text-slate-600">
                  {o.number}, from {o.submitted_by_name}
                </span>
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

export default async function Queue() {
  const user = await requireUser();
  const orders = await listOrders(await db(), user);
  const next = (o: Row) => waitingOn(o.status, o.doc_status, o.source, o.fulfilment);
  const mine = orders.filter((o) => next(o)?.role === user.role);
  const others = orders.filter((o) => next(o) && !mine.includes(o));
  const closed = orders.filter((o) => !next(o)).slice(0, 50);
  return (
    <div className="space-y-10">
      <section>
        <h1 className="text-2xl font-bold">Waiting on you ({mine.length})</h1>
        <Orders orders={mine} mine empty="Nothing needs your attention right now." />
      </section>
      <section>
        <h2 className="text-lg font-semibold">In progress with others ({others.length})</h2>
        <Orders orders={others} empty="No other open orders." />
      </section>
      {closed.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold">Recently closed</h2>
          <Orders orders={closed} empty="" />
        </section>
      )}
    </div>
  );
}
