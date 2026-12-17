import type { Metadata } from "next";
import { getSite } from "../../site-content.ts";
import { Contact, Services } from "../sections.tsx";

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "What we do",
  description: "Food, supplements, agricultural products and field contracts from Rick Investments Limited, Lagos.",
};

export default async function Page() {
  const site = await getSite();
  return (
    <div className="mx-auto max-w-5xl px-6 py-14">
      <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">What we do</h1>
      <Services site={site} />
      <h2 className="mt-16 text-2xl font-bold">Ask about a service</h2>
      <Contact site={site} />
    </div>
  );
}
