import { getProducts, getSite } from "../site-content.ts";
import { OrderBuilder } from "./order-builder.tsx";
import { ProductList } from "./product-list.tsx";
import { ShoppingList } from "./shopping-list.tsx";
import { SectionHead } from "./sections.tsx";

/** The price list with its calculator. Until any price is set, customers send a plain list instead. */
export async function Shop() {
  const site = await getSite();
  const products = await getProducts();
  const priced = products.filter((p) => p.price_kobo);
  const others = products.filter((p) => !p.price_kobo);
  const names = products.length
    ? products.filter((p) => p.availability !== "out").map((p) => p.name as string)
    : site.services.map((s) => s.title);
  return (
    <>
      <section id="order" className="bg-canvas scroll-mt-12">
        <div className="wrap py-20 md:py-28">
          <div className="mb-12">
            <SectionHead
              title={priced.length ? "Today's prices." : "Make your list."}
              sub={priced.length ? "Add what you want, see the total and place your order. Our team calls you to confirm." : "Pick what you need and send it to us in one go."}
            />
          </div>
          {priced.length ? (
            <OrderBuilder
              phone={site.hotlines[0]}
              chat={site.whatsapp}
              products={priced.map((p) => ({
                name: p.name, description: p.description, unit: p.unit, out: p.availability === "out",
                low: p.availability === "low", price: Number(p.price_kobo), kg: p.unit_kg ? Number(p.unit_kg) : null,
                category: p.category ?? null, image: p.has_image ? `/product-image/${p.id}` : null,
              }))}
            />
          ) : (
            <ShoppingList names={names} phone={site.hotlines[0]} email={site.email} />
          )}
        </div>
      </section>
      {others.length > 0 && (
        <section className="wrap pb-20 md:pb-28">
          <h2 className="section-title mb-10">Ask us for a price.</h2>
          <ProductList products={others} />
        </section>
      )}
    </>
  );
}
