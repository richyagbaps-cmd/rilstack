import type { Metadata } from "next";
import { getSite } from "../../site-content.ts";

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "About us",
  description: "About Rick Investments Limited, a consumables trading company in Lagos, Nigeria.",
};

export default async function Page() {
  const site = await getSite();
  return (
    <div className="mx-auto max-w-5xl px-6 py-14">
      <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">About us</h1>
      <p className="mt-6 max-w-prose whitespace-pre-line text-lg leading-relaxed text-slate-600">{site.about}</p>
    </div>
  );
}
