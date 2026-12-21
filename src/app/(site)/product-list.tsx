import type { Row } from "../../lib/db.ts";
import { AVAILABILITY, type Availability } from "../../lib/catalog.ts";

const BADGE = { in_stock: "bg-mint", low: "bg-maize", out: "bg-pale" };

export function ProductList({ products }: { products: Row[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {products.map((p) => (
        <li key={p.name} className="card flex flex-col gap-3 !p-6">
          <div>
            <span className={`badge ${BADGE[p.availability as Availability]}`}>
              {AVAILABILITY[p.availability as Availability]}
            </span>
          </div>
          <div>
            <h3 className="break-words text-lg font-bold">{p.name}</h3>
            {p.description && <p className="soft mt-1">{p.description}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}
