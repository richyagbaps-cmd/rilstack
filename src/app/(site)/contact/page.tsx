import type { Metadata } from "next";
import { getSite } from "../../site-content.ts";
import { Contact, PageHead, Promises } from "../sections.tsx";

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
      <div className="wrap py-16 md:py-20">
        <Contact site={site} />
        <h2 className="headline mb-8 mt-20">Why buy from us</h2>
        <Promises />
      </div>
    </>
  );
}
