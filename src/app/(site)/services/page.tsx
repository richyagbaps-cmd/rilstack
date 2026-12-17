import type { Metadata } from "next";
import { getSite } from "../../site-content.ts";
import { PageHead, Services, Steps } from "../sections.tsx";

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
      <div className="mx-auto max-w-6xl px-6 py-14 md:py-20">
        <Services site={site} />
        <h2 className="mb-10 mt-20 font-slab text-3xl font-bold md:text-4xl">How to order</h2>
        <Steps />
      </div>
    </>
  );
}
