import type { Metadata } from "next";
import { AVAILABILITY, type Availability } from "../../../lib/catalog.ts";
import { getProducts, getSite } from "../../site-content.ts";

const BADGE = {
  in_stock: "bg-green-100 text-green-900",
  low: "bg-amber-100 text-amber-950",
  out: "bg-slate-200 text-slate-700",
};

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "Our products",
  description: "Products sold by Rick Investments Limited, Lagos, and whether they are in stock.",
};

export default async function Page() {
  const site = await getSite();
  const products = await getProducts();
  return (
    <div className="mx-auto max-w-5xl px-6 py-14">
      <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Our products</h1>
      {products.length ? (
        <>
          <p className="mt-4 text-slate-600">To order or ask for a price, call {site.hotlines[0]}.</p>
          <ul className="mt-8 grid gap-x-10 sm:grid-cols-2">
            {products.map((p) => (
              <li key={p.name} className="border-b border-slate-200 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h2 className="text-lg font-semibold">{p.name}</h2>
                  <span className={`rounded-full px-3 py-1 text-sm font-medium ${BADGE[p.availability as Availability]}`}>
                    {AVAILABILITY[p.availability as Availability]}
                  </span>
                </div>
                {p.description && <p className="mt-1 text-slate-600">{p.description}</p>}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-4 text-slate-600">Call {site.hotlines[0]} to ask what we have in stock today.</p>
      )}
    </div>
  );
}
