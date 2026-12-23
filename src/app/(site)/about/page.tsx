import type { Metadata } from "next";
import Image from "next/image";
import { getSite } from "../../site-content.ts";
import { OrderBand, PageHead, Promises } from "../sections.tsx";

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "About us",
  description: "About Rick Investments Limited, a consumables trading company in Lagos, Nigeria.",
};

export default async function Page() {
  const site = await getSite();
  return (
    <>
      <PageHead title="About us">A Lagos company trading food, supplements and agricultural products.</PageHead>
      <div className="wrap grid items-start gap-12 py-16 md:grid-cols-[1.6fr_1fr] md:py-20">
        <p className="max-w-prose whitespace-pre-line text-lg leading-relaxed">{site.about}</p>
        <div className="mx-auto w-full max-w-xs rounded-3xl bg-white p-10 shadow-2xl shadow-violet-900/40 ring-1 ring-white/10">
          <Image
            src="/images/rick-investments-logo.png"
            alt="The company emblem: a man holding up a crest with two ears of grain"
            width={871}
            height={900}
            className="h-auto w-full"
          />
        </div>
      </div>
      <section className="wrap">
        <h2 className="headline mb-8">Why buy from us</h2>
        <Promises />
      </section>
      <OrderBand site={site} />
    </>
  );
}
