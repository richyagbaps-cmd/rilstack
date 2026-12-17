import type { Metadata } from "next";
import Image from "next/image";
import { getSite } from "../../site-content.ts";
import { PageHead } from "../sections.tsx";

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "About us",
  description: "About Rick Investments Limited, a consumables trading company in Lagos, Nigeria.",
};

export default async function Page() {
  const site = await getSite();
  return (
    <>
      <PageHead title="About us" />
      <div className="mx-auto grid max-w-6xl items-start gap-12 px-6 py-14 md:grid-cols-[1.6fr_1fr] md:py-20">
        <p className="max-w-prose whitespace-pre-line text-xl leading-relaxed">{site.about}</p>
        <Image
          src="/images/rick-investments-logo.png"
          alt="The company emblem: a man holding up a crest with two ears of grain"
          width={871}
          height={900}
          className="mx-auto h-auto w-full max-w-xs"
        />
      </div>
    </>
  );
}
