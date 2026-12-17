import type { Metadata } from "next";
import { getSite } from "../../site-content.ts";
import { Contact } from "../sections.tsx";

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "Contact",
  description: "Phone, email and office address of Rick Investments Limited, Okota, Lagos.",
};

export default async function Page() {
  const site = await getSite();
  return (
    <div className="mx-auto max-w-5xl px-6 py-14">
      <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Contact</h1>
      <p className="mt-4 text-slate-600">To place an order, call or message us, or come to the office.</p>
      <Contact site={site} />
    </div>
  );
}
