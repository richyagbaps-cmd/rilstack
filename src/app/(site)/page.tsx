import { COMPANY } from "../company";
import { getSite, telephone } from "../site-content.ts";
import { Contact, OrderBand, Promises, SectionHead, Services, Steps } from "./sections.tsx";
import { Shop } from "./shop.tsx";

export const revalidate = 3600;

export default async function Home() {
  const site = await getSite();
  return (
    <>
      <section className="bg-canvas">
        <div className="wrap pb-12 pt-16 text-center md:pb-12 md:pt-24">
          <p className="eyebrow">Okota, Lagos · RC {COMPANY.rc}</p>
          <h1 className="mx-auto mt-4 max-w-4xl text-[2.5rem] font-semibold leading-[1.07] tracking-[-0.28px] [text-wrap:balance] md:text-[3.5rem]">
            Food and agricultural supplies you can rely on.
          </h1>
          <p className="section-sub mx-auto mt-5 max-w-2xl">{site.intro}</p>
          <div className="mt-12 flex flex-wrap items-center justify-center gap-x-8 gap-y-4">
            <a href={telephone(site.hotlines[0])} className="btn bg-brand px-7 py-3 text-onbrand">Call to order</a>
            <a href="#order" className="btn-ghost text-lg">See prices ›</a>
          </div>
        </div>
      </section>

      <Shop />

      <section className="bg-deep">
        <div className="wrap py-20 md:py-28">
          <div className="mb-12">
            <SectionHead title="What we trade." sub="Supplies for traders, shops, restaurants and businesses across Lagos." />
          </div>
          <Services site={site} tile="bg-canvas" />
        </div>
      </section>

      <section className="bg-canvas">
        <div className="wrap py-20 md:py-28">
          <div className="mb-12">
            <SectionHead title="How ordering works." sub="Four steps, and nothing is paid until we have spoken." />
          </div>
          <Steps tile="bg-deep" />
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

      <section className="bg-canvas">
        <div className="wrap grid items-start gap-12 py-20 md:py-28 lg:grid-cols-[1fr_1.6fr]">
          <SectionHead title="Get in touch." sub="To ask about stock or prices, call, WhatsApp or visit the office." />
          <Contact site={site} />
        </div>
      </section>

      <OrderBand site={site} href="#order" />
    </>
  );
}
