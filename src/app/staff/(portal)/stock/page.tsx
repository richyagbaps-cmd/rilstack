import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AVAILABILITY, type Availability } from "../../../../lib/catalog.ts";
import { db, type Row } from "../../../../lib/db.ts";
import { STATUSES, when, type Status } from "../../../../lib/rules.ts";
import { requireUser } from "../../../../lib/session.ts";
import {
  keepsStock,
  owed,
  seesStock,
  stockList,
  stockMoves,
  unsupplied,
} from "../../../../lib/stock.ts";
import { stockAction } from "../../actions.ts";
import { ActionForm, field } from "../../forms.tsx";
import { Top } from "../../pieces.tsx";

export const metadata: Metadata = { title: "Stock" };

const qty = (n: unknown) =>
  Number(n).toLocaleString("en-NG", { maximumFractionDigits: 3 });

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<{ product?: string }>;
}) {
  const user = await requireUser();
  if (!seesStock(user)) notFound();
  const { product } = await searchParams;
  const { query } = await db();
  const products = await stockList(query);
  const chosen = products.find((p) => p.id === product);
  const moves = await stockMoves(query, chosen?.id);
  const keeps = keepsStock(user);
  const waiting = await unsupplied(query);
  const promised = await owed(query);
  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <Top title="Stock" />
        <p className="soft mt-1 max-w-2xl">
          What is in the store now. Each product is counted from the first time
          the warehouse records a count or goods received. Goods come off the
          moment the director signs a waybill, and go back if the order is
          cancelled before they leave. The website shows &ldquo;Out of
          stock&rdquo; by itself when a product reaches zero.
        </p>
      </div>

      <section className="card !p-0">
        {!products.length && (
          <p className="p-5">No products yet. Add them under Products.</p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wider text-ink/60">
              <tr>
                <th className="px-5 py-3">Product</th>
                <th className="px-3 py-3 text-right">In the store</th>
                <th className="px-3 py-3 text-right">Sold, not supplied</th>
                <th className="px-3 py-3 text-right">Free to sell</th>
                <th className="px-5 py-3">Shown as</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => {
                const n = Number(p.stock);
                return (
                  <tr key={p.id} className="border-b border-line last:border-0">
                    <td className="px-5 py-3">
                      <Link
                        href={`/staff/stock?product=${p.id}`}
                        className="font-medium hover:underline"
                      >
                        {p.name}
                      </Link>
                    </td>
                    {!p.counted ? (
                      <td colSpan={3} className="soft px-3 py-3 text-right">
                        Not counted yet
                        {keeps
                          ? ": record a count or goods received to start"
                          : ""}
                      </td>
                    ) : (
                      <>
                        <td
                          className={`px-3 py-3 text-right font-semibold tabular-nums ${n < 0 ? "text-danger" : ""}`}
                        >
                          {qty(n)} {p.unit}
                          {n < 0 && (
                            <span className="block text-xs font-normal">
                              Below zero: count the store
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {qty(promised.get(p.name.toLowerCase()) ?? 0)}
                        </td>
                        <td
                          className={`px-3 py-3 text-right font-semibold tabular-nums ${n - (promised.get(p.name.toLowerCase()) ?? 0) < 0 ? "text-danger" : ""}`}
                        >
                          {qty(n - (promised.get(p.name.toLowerCase()) ?? 0))}
                        </td>
                      </>
                    )}
                    <td className="px-5 py-3">
                      <span
                        className={`badge ${p.availability === "in_stock" ? "bg-mint" : p.availability === "low" ? "bg-maize" : "bg-peach"}`}
                      >
                        {AVAILABILITY[p.availability as Availability]}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <p className="soft -mt-5 text-sm">
        Sold, not supplied: approved orders whose goods have not left yet. Free
        to sell is what is left once they are supplied. When it runs out, only
        the director can approve more sales.
      </p>

      <section>
        <h2 className="heading">Sold, not yet supplied</h2>
        {!waiting.length ? (
          <p className="soft mt-2">Every approved order has been supplied.</p>
        ) : (
          <ul className="card-list mt-3">
            {waiting.map((o) => (
              <li
                key={o.order_id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm"
              >
                <div className="min-w-0">
                  <p>
                    <Link
                      href={`/staff/orders/${o.order_id}`}
                      className="font-medium hover:underline"
                    >
                      {o.number}
                    </Link>
                    , {o.customer_name}
                    <span className="soft">
                      {" "}
                      {o.invoice
                        ? `on invoice ${o.invoice}`
                        : "invoice not signed yet"}
                    </span>
                  </p>
                  <p className="soft">
                    {o.items
                      .map((i) => `${qty(i.quantity)} ${i.unit} ${i.product}`)
                      .join(", ")}
                  </p>
                </div>
                <span className="badge bg-pale">
                  {STATUSES[o.status as Status]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {keeps && products.length > 0 && (
        <div className="grid gap-6 md:grid-cols-2">
          <section className="card">
            <h2 className="heading">Goods received</h2>
            <p className="soft mb-3 mt-1 text-sm">Adds to the store.</p>
            <ActionForm
              action={stockAction}
              hidden={{ kind: "received" }}
              submit="Add to stock"
            >
              <Choose products={products} chosen={chosen?.id} />
              <label className="block text-sm font-medium">
                How many came in
                <input
                  name="quantity"
                  inputMode="decimal"
                  className={field}
                  required
                />
              </label>
              <label className="block text-sm font-medium">
                From or about (optional)
                <input
                  name="note"
                  maxLength={200}
                  className={field}
                  placeholder="Supplier, container or delivery number"
                />
              </label>
            </ActionForm>
          </section>
          <section className="card">
            <h2 className="heading">Count the store</h2>
            <p className="soft mb-3 mt-1 text-sm">
              Sets the number to what is really there, and keeps the reason.
            </p>
            <ActionForm
              action={stockAction}
              hidden={{ kind: "count" }}
              submit="Save the count"
              tone="plain"
            >
              <Choose products={products} chosen={chosen?.id} />
              <label className="block text-sm font-medium">
                How many are there now
                <input
                  name="quantity"
                  inputMode="decimal"
                  className={field}
                  required
                />
              </label>
              <label className="block text-sm font-medium">
                Why it is different
                <input
                  name="note"
                  maxLength={200}
                  className={field}
                  required
                  placeholder="Monthly count, 3 cartons damaged"
                />
              </label>
            </ActionForm>
          </section>
        </div>
      )}

      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="heading">
            {chosen ? `Movements: ${chosen.name}` : "Latest movements"}
          </h2>
          {chosen && (
            <Link href="/staff/stock" className="text-sm underline">
              Show all products
            </Link>
          )}
        </div>
        {!moves.length ? (
          <p className="soft mt-2">Nothing has moved yet.</p>
        ) : (
          <ul className="card-list mt-3">
            {moves.map((m) => {
              const n = Number(m.change);
              return (
                <li
                  key={m.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <p>
                      <span className="font-medium">{m.product}</span>:{" "}
                      {m.reason}
                      {m.order_id && (
                        <>
                          {" "}
                          <Link
                            href={`/staff/orders/${m.order_id}`}
                            className="underline"
                          >
                            Open order
                          </Link>
                        </>
                      )}
                    </p>
                    <p className="soft text-xs">
                      {when(m.created_at)}, {m.by_name}
                    </p>
                  </div>
                  <p className="tabular-nums">
                    <span
                      className={`font-semibold ${n < 0 ? "text-danger" : "text-[#1d6b40]"}`}
                    >
                      {n > 0 ? "+" : ""}
                      {qty(n)}
                    </span>
                    <span className="soft">
                      {" "}
                      leaves {qty(m.balance)} {m.unit}
                    </span>
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Choose({ products, chosen }: { products: Row[]; chosen?: string }) {
  return (
    <label className="block text-sm font-medium">
      Product
      <select
        name="product_id"
        className={field}
        defaultValue={chosen ?? ""}
        required
      >
        <option value="" disabled>
          Choose a product
        </option>
        {products.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.unit ? ` (${p.unit})` : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
