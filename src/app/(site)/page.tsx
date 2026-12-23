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
      <section className="hero grid-lines relative overflow-hidden bg-deep text-white">
        <div className="wrap relative z-10 grid items-center gap-12 py-16 md:py-24 lg:grid-cols-[1.2fr_1fr] lg:py-28">
          <div className="rise">
            <p className="pill text-white/85">
              <span className="live-dot" aria-hidden="true" />
              Taking orders now · Okota, Lagos
            </p>
            <h1 className="mt-6 text-4xl font-bold leading-[1.06] tracking-tight [text-wrap:balance] sm:text-5xl lg:text-[3.6rem]">
              Food and agricultural supplies <span className="text-gradient">you can rely on</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/75">{site.intro}</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <a href="#order" className="btn bg-brand px-6 py-3 text-white">See prices and order</a>
              <a href={telephone(site.hotlines[0])} className="btn border border-white/25 bg-white/5 px-6 py-3 text-white backdrop-blur hover:bg-white/10">
                Call {site.hotlines[0]}
              </a>
            </div>
            <p className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/60">
              <span>RC {COMPANY.rc}</span>
              <span aria-hidden="true">·</span>
              <span>NAFDAC registered products</span>
              <span aria-hidden="true">·</span>
              <span>Signed invoice with every order</span>
            </p>
          </div>
          <ul className="glass rise rise-2 grid gap-px overflow-hidden rounded-2xl sm:grid-cols-2">
            {FACTS.map(([icon, title, text]) => (
              <li key={title} className="p-6">
                <span className="icon-tile flex h-11 w-11 items-center justify-center rounded-xl">
                  <Icon d={icon} className="h-5 w-5" />
                </span>
                <p className="mt-4 font-semibold">{title}</p>
                <p className="mt-1 text-sm leading-relaxed text-white/65">{text}</p>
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

      <section className="wrap py-16 md:py-24">
        <div className="cta-band relative overflow-hidden rounded-3xl px-6 py-12 text-white sm:px-12 md:py-16">
          <div className="grid items-center gap-8 lg:grid-cols-[1.4fr_1fr]">
            <div>
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Ready to place an order?</h2>
              <p className="mt-3 max-w-xl text-lg text-white/75">Make your list above and send it, or call us. We confirm every order by phone before you pay.</p>
            </div>
            <div className="flex flex-wrap gap-3 lg:justify-end">
              <a href="#order" className="btn bg-white px-6 py-3 font-semibold text-[#2e1065] hover:bg-white/90">Make your list</a>
              <a href={telephone(site.hotlines[0])} className="btn border border-white/30 px-6 py-3 text-white hover:bg-white/10">Call {site.hotlines[0]}</a>
            </div>
          </div>
        </div>
      </section>

      <section className="wrap grid items-start gap-12 pb-16 md:pb-24 lg:grid-cols-[1fr_2fr]">
        <div>
          <h2 className="headline">Get in touch</h2>
          <p className="soft mt-3 text-lg">To ask about stock or prices, call us or visit the office.</p>
        </div>
        <Contact site={site} />
      </section>
    </>
  );
}
