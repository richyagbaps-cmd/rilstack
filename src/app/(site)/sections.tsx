import { mapLink, telephone, whatsapp } from "../site-content.ts";
import type { Site } from "../../lib/catalog.ts";
import { COMPANY } from "../company";
import { CopyNumber } from "./copy-number.tsx";
import { OpenNow } from "./open-now.tsx";
import { WhatsAppIcon } from "./whatsapp-icon.tsx";
export { WhatsAppIcon };

export function Icon({ d, className = "h-6 w-6" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** A section's heading and its one-line subtitle. */
export function SectionHead({ title, sub, center }: { title: string; sub?: string; center?: boolean }) {
  return (
    <div className={center ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      <h2 className="section-title">{title}</h2>
      {sub && <p className="section-sub mt-3">{sub}</p>}
    </div>
  );
}

/** The heading at the top of every inner page. */
export function PageHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="bg-canvas">
      <div className="wrap pb-12 pt-16 md:pb-16 md:pt-24">
        <h1 className="text-[2.5rem] font-semibold leading-[1.07] tracking-[-0.015em] md:text-[3.5rem]">{title}</h1>
        {children && <div className="section-sub mt-4 max-w-2xl">{children}</div>}
      </div>
    </div>
  );
}

const KINDS: { words: RegExp; icon: string }[] = [
  { words: /fish|seafood/i, icon: "M2.5 12 C6.5 6 13.5 6 17.5 12 C13.5 18 6.5 18 2.5 12Z M17.5 12 L21.5 8 V16Z M7.5 11 h.01" },
  { words: /supplement|vitamin|health/i, icon: "M9 3 H15 V6 L17 9 V21 H7 V9 L9 6Z M7 13 H17 M7 17 H17" },
  { words: /packa|packed|tin|carton|processed food/i, icon: "M4 8 L12 4 L20 8 V16 L12 20 L4 16Z M4 8 L12 12 L20 8 M12 12 V20" },
  { words: /contract|field|land/i, icon: "M8 4 H16 V7 H8Z M6 5.5 H5 V21 H19 V5.5 H18 M9 13 L11 15 L15 11" },
  { words: /agric|farm|produce|maize|crop/i, icon: "M4 20 H20 M12 20 V11 M12 11 C12 7 9 5 5 5 C5 9 8 11 12 11Z M12 14 C12 10 15 8 19 8 C19 12 16 14 12 14Z" },
  { words: /./, icon: "M8 4 H16 L14 8 C18 10 19 14 19 17 C19 20 17 21 12 21 C7 21 5 20 5 17 C5 14 6 10 10 8Z" },
];

/** What we trade, as tiles. Sit them on the opposite surface to the section around them. */
export function Services({ site, tile = "bg-canvas" }: { site: Site; tile?: string }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {site.services.map((service) => {
        const kind = KINDS.find((k) => k.words.test(service.title)) ?? KINDS.at(-1)!;
        return (
          <li key={service.title} className={`rounded-[18px] p-7 ${tile}`}>
            <Icon d={kind.icon} className="h-12 w-12 text-accent" />
            <h3 className="mt-5 text-[1.3125rem] font-semibold leading-snug">{service.title}</h3>
            {service.text && <p className="soft mt-2 text-[0.9375rem] leading-relaxed">{service.text}</p>}
          </li>
        );
      })}
    </ul>
  );
}

const STEPS = [
  ["Choose", "Build your list on rilstack.xyz."],
  ["Call or WhatsApp", "We confirm availability, the total and the delivery fee."],
  ["Pay", "Transfer, POS or cash. No card details ever touch this site."],
  ["Signed invoice, signed waybill", "Every order ships with both."],
];

export function Steps({ tile = "bg-deep" }: { tile?: string }) {
  return (
    <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {STEPS.map(([title, text], i) => (
        <li key={title} className={`rounded-[18px] p-7 ${tile}`}>
          <span className="block text-5xl font-semibold tabular-nums tracking-tight">{i + 1}</span>
          <h3 className="mt-6 text-lg font-semibold">{title}</h3>
          <p className="soft mt-1.5 text-[0.9375rem] leading-relaxed">{text}</p>
        </li>
      ))}
    </ol>
  );
}

function Row({ label, children, aside }: { label: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-2 py-5">
      <div>
        <dt className="eyebrow">{label}</dt>
        <dd className="mt-1 text-[1.3125rem] leading-snug">{children}</dd>
      </div>
      {aside}
    </div>
  );
}

/** Phone, WhatsApp, office, email and hours, as large rows a thumb can hit. */
export function Contact({ site }: { site: Site }) {
  return (
    <dl className="divide-y divide-white/10 rounded-[18px] bg-deep px-6 sm:px-8">
      {site.hotlines.map((number) => (
        <Row key={number} label="Call" aside={<CopyNumber number={number} />}>
          <a href={telephone(number)} className="whitespace-nowrap hover:text-accent">{number}</a>
        </Row>
      ))}
      {site.whatsapp && (
        <Row label="WhatsApp">
          <a href={whatsapp(site.whatsapp)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-accent hover:underline">
            <WhatsAppIcon className="h-5 w-5" /> Chat on {site.whatsapp}
          </a>
        </Row>
      )}
      <Row label="Office">
        <a href={mapLink(site.address)} target="_blank" rel="noopener noreferrer" className="hover:text-accent">
          {site.address}
        </a>
        <a href={mapLink(site.address)} target="_blank" rel="noopener noreferrer" className="link mt-1 block text-base">Get directions ›</a>
      </Row>
      <Row label="Email">
        <a href={`mailto:${site.email}`} className="break-all hover:text-accent">{site.email}</a>
      </Row>
      {site.hours && (
        <Row label="Opening hours" aside={<OpenNow hours={site.hours} />}>
          <span className="whitespace-pre-line">{site.hours}</span>
        </Row>
      )}
    </dl>
  );
}

export const PROMISES = [
  ["M12 3 L20 6 V12 C20 16.5 16.5 20 12 21 C7.5 20 4 16.5 4 12 V6Z M8.5 12 L11 14.5 L15.5 10", "Registered company", `With the Corporate Affairs Commission, RC ${COMPANY.rc}.`],
  ["M9 3 H15 V6 L17 9 V21 H7 V9 L9 6Z M9.5 14 L11.3 15.8 L14.5 12.5", "NAFDAC registered", "Every product we sell is registered with NAFDAC. Check the registration in person at our office."],
  ["M6 4 H9 L11 9 L8.5 11 C9.5 13 11 14.5 13 15.5 L15 13 L20 15 V18 C20 20 18 20 17 20 C10 19 5 14 4 7 C4 5 5 4 6 4Z", "Confirmed by phone", "We call you about every order before you pay anything."],
  ["M7 3 H14 L18 7 V21 H7Z M14 3 V7 H18 M10 12 H15 M10 16 H15", "Signed papers", "A signed invoice when you pay and a signed waybill with the goods."],
] as const;

/** Why buy from us, as a row of tiles. */
export function Promises({ tile = "bg-deep" }: { tile?: string }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {PROMISES.map(([icon, title, text]) => (
        <li key={title} className={`rounded-[18px] p-7 ${tile}`}>
          <Icon d={icon} className="h-9 w-9 text-accent" />
          <h3 className="mt-5 text-lg font-semibold">{title}</h3>
          <p className="soft mt-1.5 text-[0.9375rem] leading-relaxed">{text}</p>
        </li>
      ))}
    </ul>
  );
}

/** The closing call to order, on every page. One white pill. */
export function OrderBand({ site, href = "/#order", surface = "bg-deep" }: { site: Site; href?: string; surface?: string }) {
  return (
    <section className={surface}>
      <div className="wrap py-20 text-center md:py-28">
        <SectionHead center title="Ready to order?" sub="Build your list, then call or WhatsApp us. We confirm every order by phone before you pay." />
        <div className="mt-9 flex flex-wrap items-center justify-center gap-x-8 gap-y-4">
          <a href={telephone(site.hotlines[0])} className="btn bg-brand px-7 py-3 text-onbrand">Call to order</a>
          {site.whatsapp && (
            <a href={whatsapp(site.whatsapp)} target="_blank" rel="noopener noreferrer" className="btn-ghost text-lg">WhatsApp us ›</a>
          )}
          <a href={href} className="btn-ghost text-lg">See prices ›</a>
        </div>
      </div>
    </section>
  );
}
