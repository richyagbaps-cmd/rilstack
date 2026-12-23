import type { Row } from "../../lib/db.ts";
import { AVAILABILITY, type Availability } from "../../lib/catalog.ts";

const BADGE = { in_stock: "badge-in", low: "badge-low", out: "badge-out" };

export function ProductList({ products }: { products: Row[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {products.map((p) => (
        <li key={p.name} className="flex flex-col gap-3 overflow-hidden rounded-[18px] bg-deep">
          {p.has_image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/product-image/${p.id}`} alt={p.name} loading="lazy" className="aspect-[4/3] w-full object-contain p-6" />
          ) : (
            <div className="pt-6" aria-hidden />
          )}
          <div className="flex flex-col gap-3 px-6 pb-6">
          <div>
            <span className={`badge ${BADGE[p.availability as Availability]}`}>
              {AVAILABILITY[p.availability as Availability]}
            </span>
          </div>
          <div>
            {p.category && <p className="eyebrow">{p.category}</p>}
            <h3 className="mt-1 break-words text-[1.0625rem] font-semibold">{p.name}</h3>
            {p.description && <p className="soft mt-1">{p.description}</p>}
          </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
