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
      <PageHead title="About us" panel="bg-sky" edge="#7dd3ff" cast={["yam", "tomato", "nut"]} />
      <div className="wrap grid items-center gap-14 pb-20 pt-24 md:grid-cols-[1.6fr_1fr] md:pb-28 md:pt-32">
        <p className="max-w-prose whitespace-pre-line text-xl leading-relaxed md:text-2xl md:leading-relaxed">{site.about}</p>
        <div className="mx-auto w-64 -rotate-6 rounded-full bg-maize p-10 md:w-full md:max-w-sm md:p-14">
        <Image
          src="/images/rick-investments-logo.png"
          alt="The company emblem: a man holding up a crest with two ears of grain"
          width={871}
          height={900}
          className="h-auto w-full mix-blend-multiply"
        />
        </div>
      </div>
    </>
  );
}
