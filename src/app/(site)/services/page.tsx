import type { Metadata } from "next";
import { getSite } from "../../site-content.ts";
import { OrderBand, PageHead, Services, Steps } from "../sections.tsx";

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "What we do",
  description: "Food, supplements, agricultural products and field contracts from Rick Investments Limited, Lagos.",
};

export default async function Page() {
  const site = await getSite();
  return (
    <>
      <PageHead title="What we do">{site.intro}</PageHead>
      <div className="wrap py-16 md:py-20">
        <Services site={site} />
        <h2 className="headline mb-10 mt-20">How to order</h2>
        <Steps />
      </div>
      <OrderBand site={site} />
    </>
  );
}
