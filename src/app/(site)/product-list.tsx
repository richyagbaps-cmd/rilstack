import type { Row } from "../../lib/db.ts";
import { AVAILABILITY, type Availability } from "../../lib/catalog.ts";

const BADGE = {
  in_stock: "bg-leaf text-white",
  low: "bg-maize text-ink",
  out: "bg-slate-200 text-slate-800",
};

export function ProductList({ products }: { products: Row[] }) {
  return (
    <ul className="grid gap-x-12 sm:grid-cols-2">
      {products.map((p) => (
        <li key={p.name} className="border-b-2 border-ink/15 py-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-slab text-xl font-bold">{p.name}</h3>
            <span className={`rounded px-2.5 py-1 text-sm font-semibold ${BADGE[p.availability as Availability]}`}>
              {AVAILABILITY[p.availability as Availability]}
            </span>
          </div>
          {p.description && <p className="mt-1 text-lg text-slate-700">{p.description}</p>}
        </li>
      ))}
    </ul>
  );
}
