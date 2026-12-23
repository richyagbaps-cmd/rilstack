import { field } from "../../forms.tsx";
import { OrderList } from "../../order-list.tsx";
import { PdfLink, Top } from "../../pieces.tsx";
import { BulkOrders } from "../../bulk.tsx";
import { db } from "../../../../lib/db.ts";
import { ROLES, SOURCES, STATUSES, has, today } from "../../../../lib/rules.ts";
import { requireUser } from "../../../../lib/session.ts";
import { listOrders, type Filter } from "../../../../lib/workflow.ts";

export default async function Orders({
  searchParams,
}: {
  searchParams: Promise<Filter>;
}) {
  const user = await requireUser();
  const filter = Object.fromEntries(
    Object.entries(await searchParams).filter(
      ([, value]) => typeof value === "string",
    ),
  ) as Filter;
  const orders = await listOrders(await db(), user, filter);
  const people = new Map<
    string,
    {
      name: string;
      sent: number;
      returned: number;
      done: number;
      cancelled: number;
    }
  >();
  for (const o of orders) {
    const p = people.get(o.submitted_by) ?? {
      name: o.submitted_by_name,
      sent: 0,
      returned: 0,
      done: 0,
      cancelled: 0,
    };
    p.sent++;
    if (o.status === "returned") p.returned++;
    if (o.status === "completed") p.done++;
    if (o.status === "cancelled") p.cancelled++;
    people.set(o.submitted_by, p);
  }
  return (
    <div className="space-y-8">
      <Top title="Orders">
        <PdfLink what="orders" with={filter} />
        {has(user, "director", "accountant") && filter.from && filter.to && (
          <PdfLink
            what="invoices"
            with={{ from: filter.from, to: filter.to }}
            label="All invoices signed in these dates"
          />
        )}
        {has(user, "director", "warehouse") && (
          <PdfLink what="waybills" with={{ from: filter.from ?? today(), to: filter.to ?? today() }} label={filter.from ? "Waybills signed in these dates" : "Today's waybills"} />
        )}
      </Top>
      {has(user, "director") && (
        <BulkOrders orders={orders.filter((o) => o.status === "item_list_review" && o.doc_status === "in_review" && !o.refund_request)} what="approve" title="Approve several item lists" submit="Approve the ticked lists" />
      )}
      {has(user, "warehouse", "director") && (
        <BulkOrders orders={orders.filter((o) => o.status === "invoice_recorded").map((o) => ({ ...o, total: null }))} what="load_goods" title="Mark several orders loaded" submit="Mark the ticked orders loaded" />
      )}
      <form className="card space-y-4">
        <div className="flex items-end gap-3">
          <label className="min-w-0 flex-1 text-sm font-medium">
            Order number, customer or phone
            <input
              className={field}
              name="q"
              type="search"
              defaultValue={filter.q}
            />
          </label>
          <button className="btn bg-brand text-onbrand">Search</button>
        </div>
        <details
          open={Boolean(
            filter.status || filter.source || filter.from || filter.to,
          )}
        >
          <summary className="cursor-pointer text-sm font-medium text-accent">
            More filters
          </summary>
          <div className="mt-4 grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm font-medium">
              Status
              <select
                className={field}
                name="status"
                defaultValue={filter.status ?? ""}
              >
                <option value="">All</option>
                {Object.entries(STATUSES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              Came from
              <select
                className={field}
                name="source"
                defaultValue={filter.source ?? ""}
              >
                <option value="">Anyone</option>
                {Object.entries(SOURCES).map(([value, role]) => (
                  <option key={value} value={value}>
                    {value === "website" ? "Website" : ROLES[role]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              Placed from
              <input
                className={field}
                name="from"
                type="date"
                defaultValue={filter.from}
              />
            </label>
            <label className="text-sm font-medium">
              To
              <input
                className={field}
                name="to"
                type="date"
                defaultValue={filter.to}
              />
            </label>
          </div>
        </details>
      </form>
      <section>
        <p className="text-sm text-ink/75">
          {orders.length === 500
            ? "Showing the first 500. Narrow the search to see others."
            : `${orders.length} found`}
        </p>
        <OrderList orders={orders} empty="No orders match." />
      </section>
      {has(user, "marketing_manager", "director") && people.size > 0 && (
        <section>
          <h2 className="heading">By person, for the orders above</h2>
          <div className="card mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink/40 text-left">
                  <th className="py-2 pr-3 font-medium">Name</th>
                  {["Sent", "Returned now", "Completed", "Cancelled"].map(
                    (h) => (
                      <th key={h} className="py-2 pl-3 text-right font-medium">
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {[...people].map(([id, p]) => (
                  <tr key={id} className="border-b border-ink/10 tabular-nums">
                    <td className="py-2 pr-3">{p.name}</td>
                    {[p.sent, p.returned, p.done, p.cancelled].map((n, i) => (
                      <td key={i} className="py-2 pl-3 text-right">
                        {n}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
