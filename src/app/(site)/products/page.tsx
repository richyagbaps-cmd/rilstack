import type { Metadata } from "next";
import { getProducts, getSite, telephone } from "../../site-content.ts";
import { OrderBand, PageHead, SectionHead, Services } from "../sections.tsx";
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
      <PageHead title="Our products">
        {products.length ? "Real prices, updated by our team. Build a list, then call " : "To ask what we have in stock today, call "}
        <a href={telephone(site.hotlines[0])} className="link whitespace-nowrap">
          {site.hotlines[0]}
        </a>
        .
      </PageHead>
      <Shop />
      <section className="bg-deep">
        <div className="wrap py-20 md:py-28">
          <div className="mb-12">
            <SectionHead title="What we trade." />
          </div>
          <Services site={site} tile="bg-canvas" />
        </div>
      </section>
      <OrderBand site={site} href="#order" surface="bg-canvas" />
    </>
  );
}
