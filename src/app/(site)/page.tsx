import Image from "next/image";
import { COMPANY } from "../company";
import { getSite, telephone } from "../site-content.ts";
import { Contact, Icon, Services, Steps } from "./sections.tsx";
import { Shop } from "./shop.tsx";

export const revalidate = 3600;

const FACTS = [
  ["M12 3 L20 6 V12 C20 16.5 16.5 20 12 21 C7.5 20 4 16.5 4 12 V6Z M8.5 12 L11 14.5 L15.5 10", "Registered company", `With the Corporate Affairs Commission, RC ${COMPANY.rc}.`],
  ["M9 3 H15 V6 L17 9 V21 H7 V9 L9 6Z M9.5 14 L11.3 15.8 L14.5 12.5", "NAFDAC registered", "Every product we sell is registered with NAFDAC."],
  ["M6 4 H9 L11 9 L8.5 11 C9.5 13 11 14.5 13 15.5 L15 13 L20 15 V18 C20 20 18 20 17 20 C10 19 5 14 4 7 C4 5 5 4 6 4Z", "Confirmed by phone", "We call you about every order before you pay anything."],
  ["M12 21 C8 16 5 12.5 5 9 a7 7 0 0 1 14 0 C19 12.5 16 16 12 21Z M12 11.5 a2.5 2.5 0 1 0 0 -5 a2.5 2.5 0 0 0 0 5Z", "Office in Lagos", "Plot 233 Ago Palace Way, Okota."],
];

export default async function Home() {
  const site = await getSite();
  return (
    <>
      <section className="hero relative overflow-hidden bg-deep text-white">
        <div className="wrap relative grid items-center gap-12 py-16 md:py-24 lg:grid-cols-[1.25fr_1fr]">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#ffc21a]">Consumables trading, Lagos</p>
            <h1 className="mt-4 text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl lg:text-[3.4rem]">
              Food and agricultural supplies you can rely on
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/80">{site.intro}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#order" className="btn bg-brand text-white">See prices and order</a>
              <a href={telephone(site.hotlines[0])} className="btn border border-white/40 text-white hover:bg-white/10">
                Call {site.hotlines[0]}
              </a>
            </div>
          </div>
          <ul className="grid gap-px overflow-hidden rounded-xl border border-white/15 bg-white/10 sm:grid-cols-2">
            {FACTS.map(([icon, title, text]) => (
              <li key={title} className="bg-deep/90 p-5 backdrop-blur">
                <Icon d={icon} className="h-6 w-6 text-[#ffc21a]" />
                <p className="mt-3 font-semibold">{title}</p>
                <p className="mt-1 text-sm text-white/70">{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <Shop />

      <section className="wrap py-16 md:py-24">
        <h2 className="headline">What we trade</h2>
        <p className="soft mb-10 mt-3 max-w-2xl text-lg">Supplies for traders, shops, restaurants and businesses across Lagos.</p>
        <Services site={site} />
      </section>

      <section className="border-y border-line bg-canvas">
        <div className="wrap py-16 md:py-24">
          <h2 className="headline mb-10">How to order</h2>
          <Steps />
        </div>
      </section>

      <section className="wrap grid items-start gap-12 py-16 md:py-24 lg:grid-cols-[1fr_2fr]">
        <div>
          <h2 className="headline">Get in touch</h2>
          <p className="soft mt-3 text-lg">To place an order or ask about stock, call us or visit the office.</p>
          <Image src="/images/rick-investments-logo.png" alt="" width={871} height={900} className="mt-8 hidden h-auto w-40 rounded-3xl bg-white p-3 shadow-2xl shadow-violet-900/50 ring-1 ring-white/10 lg:block" />
        </div>
        <Contact site={site} />
      </section>
    </>
  );
}
