import type { Row } from "../../lib/db.ts";
import { AVAILABILITY, type Availability } from "../../lib/catalog.ts";

const BADGE = { in_stock: "bg-mint", low: "bg-maize", out: "bg-pale" };

export function ProductList({ products }: { products: Row[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {products.map((p) => (
        <li key={p.name} className="card flex flex-col gap-3 overflow-hidden !p-0">
          {p.has_image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/product-image/${p.id}`} alt={p.name} loading="lazy" className="aspect-[4/3] w-full bg-pale object-cover" />
          ) : (
            <div className="grid aspect-[4/3] w-full place-items-center bg-gradient-to-br from-pale to-surface" aria-hidden>
              <svg viewBox="0 0 24 24" className="h-10 w-10 text-accent/60" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M21 7.5 12 3 3 7.5m18 0-9 4.5m9-4.5v9L12 21m0-9L3 7.5m9 4.5v9M3 7.5v9L12 21" /></svg>
            </div>
          )}
          <div className="flex flex-col gap-3 px-6 pb-6">
          <div>
            <span className={`badge ${BADGE[p.availability as Availability]}`}>
              {AVAILABILITY[p.availability as Availability]}
            </span>
          </div>
          <div>
            <h3 className="break-words text-lg font-bold">{p.name}</h3>
            {p.category && <p className="mt-0.5 text-sm text-accent">{p.category}</p>}
            {p.description && <p className="soft mt-1">{p.description}</p>}
          </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
