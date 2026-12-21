import { getProducts, getSite } from "../site-content.ts";
import { OrderBuilder } from "./order-builder.tsx";
import { ProductList } from "./product-list.tsx";
import { ShoppingList } from "./shopping-list.tsx";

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
      <section id="order" className="border-b border-line bg-[#f7f6f9] scroll-mt-16">
        <div className="wrap py-16 md:py-24">
          <h2 className="headline">{priced.length ? "Prices and orders" : "Make your list"}</h2>
          <p className="soft mb-10 mt-3 max-w-2xl text-lg">
            {priced.length
              ? "Add what you want and see your total straight away. We call you to confirm every order before you pay."
              : "Pick what you need and send it to us in one go."}
          </p>
          {priced.length ? (
            <OrderBuilder
              phone={site.hotlines[0]}
              products={priced.map((p) => ({
                name: p.name, description: p.description, unit: p.unit, out: p.availability === "out",
                low: p.availability === "low", price: Number(p.price_kobo), kg: p.unit_kg ? Number(p.unit_kg) : null,
              }))}
            />
          ) : (
            <ShoppingList names={names} phone={site.hotlines[0]} email={site.email} />
          )}
        </div>
      </section>
      {others.length > 0 && (
        <section className="wrap py-16 md:py-24">
          <h2 className="headline mb-10">Ask us for a price</h2>
          <ProductList products={others} />
        </section>
      )}
    </>
  );
}
