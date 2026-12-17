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
      <PageHead title="Contact" panel="bg-pink" edge="#ff9ed2" cast={["onion", "plantain", "pepper"]}>To place an order, call us or come to the office.</PageHead>
      <div className="wrap pb-20 pt-24 md:pb-28 md:pt-32">
        <Contact site={site} />
      </div>
    </>
  );
}
