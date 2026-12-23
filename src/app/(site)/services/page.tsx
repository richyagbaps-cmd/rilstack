import type { Metadata } from "next";
import { getSite } from "../../site-content.ts";
import { OrderBand, PageHead, SectionHead, Services, Steps } from "../sections.tsx";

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
      <section className="bg-canvas">
        <div className="wrap pb-20 md:pb-28">
          <Services site={site} tile="bg-deep" />
        </div>
      </section>
      <section className="bg-deep">
        <div className="wrap py-20 md:py-28">
          <div className="mb-12">
            <SectionHead title="How ordering works." sub="Four steps, and nothing is paid until we have spoken." />
          </div>
          <Steps tile="bg-canvas" />
        </div>
      </section>
      <OrderBand site={site} surface="bg-canvas" />
    </>
  );
}
