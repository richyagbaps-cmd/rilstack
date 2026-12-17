import Link from "next/link";
import { OrderList } from "../order-list.tsx";
import { db } from "../../../lib/db.ts";
import { DOCS, has } from "../../../lib/rules.ts";
import { requireUser } from "../../../lib/session.ts";
import { isMine, listOrders, nextFor } from "../../../lib/workflow.ts";

export default async function Queue({ searchParams }: { searchParams: Promise<{ gate?: string }> }) {
  const user = await requireUser();
  const { gate } = await searchParams;
  const orders = await listOrders(await db(), user);
  const mine = orders.filter((o) => isMine(user, o));
  const shown = gate ? mine.filter((o) => o.doc_kind === gate) : mine;
  const others = orders.filter((o) => nextFor(o) && !mine.includes(o));
  const closed = orders.filter((o) => !nextFor(o)).slice(0, 20);
  const signs = has(user, "director") || user.signs;
  return (
    <div className="space-y-10">
      <section>
        <h1 className="text-2xl font-bold">Waiting on you ({mine.length})</h1>
        {signs && (
          <nav className="mt-4 flex flex-wrap gap-2 text-sm" aria-label="Type of document">
            {[["", "All"], ...Object.entries(DOCS).map(([kind, name]) => [kind, `${name}s`])].map(([kind, name]) => {
              const count = kind ? mine.filter((o) => o.doc_kind === kind).length : mine.length;
              const on = (gate ?? "") === kind;
              return (
                <Link
                  key={kind}
                  href={kind ? `/staff?gate=${kind}` : "/staff"}
                  aria-current={on ? "page" : undefined}
                  className={`rounded-full border px-3 py-1 ${on ? "border-[#1b3f5f] bg-[#1b3f5f] text-white" : "border-slate-400"}`}
                >
                  {name} ({count})
                </Link>
              );
            })}
          </nav>
        )}
        <OrderList orders={shown} mine empty="Nothing needs your attention right now." />
      </section>
      <section>
        <h2 className="text-lg font-semibold">In progress with others ({others.length})</h2>
        <OrderList orders={others} empty="No other open orders." />
      </section>
      {closed.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold">Recently closed</h2>
          <OrderList orders={closed} empty="" />
        </section>
      )}
    </div>
  );
}
