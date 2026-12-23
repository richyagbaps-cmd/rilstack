import type { Metadata } from "next";
import Image from "next/image";
import { getSite } from "../../site-content.ts";
import { OrderBand, PageHead, Promises, SectionHead } from "../sections.tsx";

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
      <section className="bg-canvas">
        <div className="wrap grid items-start gap-12 pb-20 md:grid-cols-[1.6fr_1fr] md:pb-28">
          <p className="max-w-prose whitespace-pre-line text-[1.0625rem] leading-[1.625rem]">{site.about}</p>
          <div className="mx-auto w-full max-w-[14rem] rounded-[18px] bg-white p-8">
            <Image
              src="/images/rick-investments-logo.png"
              alt="The company emblem: a man holding up a crest with two ears of grain"
              width={871}
              height={900}
              className="h-auto w-full"
            />
          </div>
        </div>
      </section>
      <section className="bg-deep">
        <div className="wrap py-20 md:py-28">
          <div className="mb-12">
            <SectionHead title="Why buy from us." />
          </div>
          <Promises tile="bg-canvas" />
        </div>
      </section>
      <OrderBand site={site} surface="bg-canvas" />
    </>
  );
}
