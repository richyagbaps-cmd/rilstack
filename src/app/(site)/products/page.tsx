import type { Metadata } from "next";
import { getProducts, getSite, telephone } from "../../site-content.ts";
import { ProductList } from "../product-list.tsx";
import { PageHead, Services } from "../sections.tsx";

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "Our products",
  description: "Products sold by Rick Investments Limited, Lagos, and whether they are in stock.",
};

export default async function Page() {
  const site = await getSite();
  const products = await getProducts();
  return (
    <>
      <PageHead title="Our products">
        {products.length ? "To order or ask for a price, call " : "To ask what we have in stock today, call "}
        <a href={telephone(site.hotlines[0])} className="whitespace-nowrap font-bold underline underline-offset-4">
          {site.hotlines[0]}
        </a>
        .
      </PageHead>
      <div className="mx-auto max-w-6xl px-6 py-14 md:py-20">
        {products.length ? <ProductList products={products} /> : <Services site={site} />}
      </div>
    </>
  );
}
