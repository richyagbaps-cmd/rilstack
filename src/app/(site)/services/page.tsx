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
      <PageHead title="What we do" panel="bg-tomato" edge="#ff5a36" cast={["sack", "bottle", "corn"]}>{site.intro}</PageHead>
      <div className="wrap pb-20 pt-24 md:pb-28 md:pt-32">
        <Services site={site} />
        <h2 className="headline mb-6 mt-24">How to order</h2>
        <Steps />
      </div>
    </>
  );
}
