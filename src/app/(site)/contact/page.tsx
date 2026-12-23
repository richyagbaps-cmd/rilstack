import type { Metadata } from "next";
import { getSite } from "../../site-content.ts";
import { Contact, PageHead, Promises, SectionHead } from "../sections.tsx";

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "Contact",
  description: "Phone, email and office address of Rick Investments Limited, Okota, Lagos.",
};

export default async function Page() {
  const site = await getSite();
  return (
    <>
      <PageHead title="Contact">Place orders on our order page. For questions or complaints, call, WhatsApp or visit the office.</PageHead>
      <section className="bg-canvas">
        <div className="wrap pb-20 md:pb-28">
          <div className="max-w-3xl">
            <Contact site={site} />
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
    </>
  );
}
