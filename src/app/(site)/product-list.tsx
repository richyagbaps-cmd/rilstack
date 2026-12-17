import type { CSSProperties } from "react";
import type { Row } from "../../lib/db.ts";
import { AVAILABILITY, type Availability } from "../../lib/catalog.ts";
import { Sticker, characterFor } from "../stickers.tsx";

const BADGE = { in_stock: "bg-leaf", low: "bg-maize", out: "bg-white" };
const PANELS = ["bg-mint", "bg-peach", "bg-[#d3efff]", "bg-[#ffd9ee]", "bg-[#ffeab0]"];

export function ProductList({ products }: { products: Row[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {products.map((p, i) => (
        <li key={p.name} className={`scene flex flex-col justify-between gap-6 rounded-[2rem] p-6 ${PANELS[i % PANELS.length]}`}>
          <div className="flex items-start justify-between gap-4">
            <div className="w-28">
              <div className="hop" style={{ "--n": i } as CSSProperties}>
                <Sticker name={characterFor(p.name)} />
              </div>
            </div>
            <span className={`rounded-full px-3.5 py-1.5 text-sm font-bold ${BADGE[p.availability as Availability]}`}>
              {AVAILABILITY[p.availability as Availability]}
            </span>
          </div>
          <div>
            <h3 className="break-words font-fat text-2xl">{p.name}</h3>
            {p.description && <p className="mt-1 text-lg">{p.description}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}
