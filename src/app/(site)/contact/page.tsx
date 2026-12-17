import type { Metadata } from "next";
import { getSite } from "../../site-content.ts";
import { Contact, PageHead } from "../sections.tsx";

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "Contact",
  description: "Phone, email and office address of Rick Investments Limited, Okota, Lagos.",
};

export default async function Page() {
  const site = await getSite();
  return (
    <>
      <PageHead title="Contact">To place an order, call us or come to the office.</PageHead>
      <div className="mx-auto max-w-6xl px-6 py-14 md:py-20">
        <Contact site={site} />
      </div>
    </>
  );
}
