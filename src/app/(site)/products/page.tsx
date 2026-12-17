import type { Metadata } from "next";
import { getProducts, getSite, telephone } from "../../site-content.ts";
import { PageHead, Services } from "../sections.tsx";
import { Shop } from "../shop.tsx";

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "Our products",
  description: "Products sold by Rick Investments Limited, Lagos, and their prices per carton and per kilo.",
};

export default async function Page() {
  const site = await getSite();
  const products = await getProducts();
  return (
    <>
      <PageHead title="Our products" panel="bg-leaf" edge="#2fbf6b" cast={["mackerel", "stockfish", "croaker"]}>
        {products.length ? "Order below, or call " : "To ask what we have in stock today, call "}
        <a href={telephone(site.hotlines[0])} className="link whitespace-nowrap">
          {site.hotlines[0]}
        </a>
        .
      </PageHead>
      <Shop />
      <div className="wrap pb-20 pt-24 md:pb-28 md:pt-32">
        <h2 className="headline mb-10">What we trade</h2>
        <Services site={site} />
      </div>
    </>
  );
}
