import { telephone } from "../site-content.ts";
import type { Site } from "../../lib/catalog.ts";
import { COMPANY } from "../company";
import { CopyNumber } from "./copy-number.tsx";

export function Icon({ d, className = "h-6 w-6" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** The heading band at the top of every inner page. */
export function PageHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="hero grid-lines relative overflow-hidden border-b border-line bg-deep">
      <div className="wrap relative z-10 py-14 md:py-20">
        <h1 className="headline">{title}</h1>
        {children && <div className="soft mt-3 max-w-2xl text-lg">{children}</div>}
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

export function Services({ site }: { site: Site }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {site.services.map((service) => {
        const kind = KINDS.find((k) => k.words.test(service.title)) ?? KINDS.at(-1)!;
        return (
          <li key={service.title} className="card lift !p-6">
            <span className="icon-tile flex h-12 w-12 items-center justify-center rounded-xl">
              <Icon d={kind.icon} />
            </span>
            <h3 className="mt-4 text-lg font-bold">{service.title}</h3>
            {service.text && <p className="soft mt-1.5">{service.text}</p>}
          </li>
        );
      })}
    </ul>
  );
}

const STEPS = [
  ["Choose", "Pick from the price list here, call us or come to the office."],
  ["We confirm", "We call you to check the goods, the total and the delivery."],
  ["You pay", "Pay by transfer, POS or cash. You get a signed invoice."],
  ["You receive", "We deliver with a signed waybill, or you collect from us."],
];

export function Steps() {
  return (
    <ol className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
      {STEPS.map(([title, text], i) => (
        <li key={title} className="relative">
          <div className="flex items-center gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-base font-bold text-white shadow-lg shadow-violet-900/50">
              {i + 1}
            </span>
            {i < STEPS.length - 1 && <span className="hidden h-px flex-1 bg-gradient-to-r from-violet-400/60 to-transparent lg:block" aria-hidden="true" />}
          </div>
          <h3 className="mt-5 text-lg font-bold">{title}</h3>
          <p className="soft mt-1.5">{text}</p>
        </li>
      ))}
    </ol>
  );
}

export function Contact({ site }: { site: Site }) {
  return (
    <dl className="grid gap-4 md:grid-cols-2">
      <div className="card lift !p-6">
        <dt className="soft flex items-center gap-2.5 text-sm font-semibold"><span className="icon-tile flex h-8 w-8 items-center justify-center rounded-lg"><Icon d="M6 4 H9 L11 9 L8.5 11 C9.5 13 11 14.5 13 15.5 L15 13 L20 15 V18 C20 20 18 20 17 20 C10 19 5 14 4 7 C4 5 5 4 6 4Z" className="h-4 w-4" /></span>Call us</dt>
        {site.hotlines.map((number) => (
          <dd key={number} className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-3">
            <a href={telephone(number)} className="whitespace-nowrap text-2xl font-bold tracking-tight hover:underline sm:text-3xl">
              {number}
            </a>
            <CopyNumber number={number} />
          </dd>
        ))}
      </div>
      <div className="card lift !p-6">
        <dt className="soft flex items-center gap-2.5 text-sm font-semibold"><span className="icon-tile flex h-8 w-8 items-center justify-center rounded-lg"><Icon d="M12 21 C8 16 5 12.5 5 9 a7 7 0 0 1 14 0 C19 12.5 16 16 12 21Z M12 11.5 a2.5 2.5 0 1 0 0 -5 a2.5 2.5 0 0 0 0 5Z" className="h-4 w-4" /></span>Office</dt>
        <dd className="mt-2">
          {site.address}
          <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(site.address)}`} className="link mt-2 block" rel="noopener">
            Find us on the map
          </a>
        </dd>
      </div>
      <div className="card lift !p-6">
        <dt className="soft flex items-center gap-2.5 text-sm font-semibold"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#25D366]/15 text-[#4ade80] ring-1 ring-[#25D366]/30"><WhatsAppIcon className="h-4 w-4" /></span>WhatsApp</dt>
        <dd className="mt-2">
          <a href={COMPANY.whatsapp} target="_blank" rel="noopener noreferrer" className="btn mt-1 inline-flex items-center gap-2 bg-[#25D366] text-[#0b2e17] hover:brightness-105">
            <WhatsAppIcon className="h-5 w-5" /> Chat with us
          </a>
          <p className="soft mt-2 text-sm">{COMPANY.phone}</p>
        </dd>
      </div>
      <div className="card lift !p-6">
        <dt className="soft flex items-center gap-2.5 text-sm font-semibold"><span className="icon-tile flex h-8 w-8 items-center justify-center rounded-lg"><Icon d="M3 6 H21 V18 H3Z M3 6 L12 13 L21 6" className="h-4 w-4" /></span>Email</dt>
        <dd className="mt-2 break-words">
          <a href={`mailto:${site.email}`} className="link">{site.email}</a>
        </dd>
      </div>
      {site.hours && (
        <div className="card !p-6">
          <dt className="soft flex items-center gap-2.5 text-sm font-semibold"><span className="icon-tile flex h-8 w-8 items-center justify-center rounded-lg"><Icon d="M12 21 a9 9 0 1 0 0 -18 a9 9 0 0 0 0 18Z M12 7 V12 L15 14" className="h-4 w-4" /></span>Opening hours</dt>
          <dd className="mt-2 whitespace-pre-line">{site.hours}</dd>
        </div>
      )}
    </dl>
  );
}

export const PROMISES = [
  ["M12 3 L20 6 V12 C20 16.5 16.5 20 12 21 C7.5 20 4 16.5 4 12 V6Z M8.5 12 L11 14.5 L15.5 10", "Registered company", `With the Corporate Affairs Commission, RC ${COMPANY.rc}.`],
  ["M9 3 H15 V6 L17 9 V21 H7 V9 L9 6Z M9.5 14 L11.3 15.8 L14.5 12.5", "NAFDAC registered", "Every product we sell is registered with NAFDAC."],
  ["M6 4 H9 L11 9 L8.5 11 C9.5 13 11 14.5 13 15.5 L15 13 L20 15 V18 C20 20 18 20 17 20 C10 19 5 14 4 7 C4 5 5 4 6 4Z", "Confirmed by phone", "We call you about every order before you pay anything."],
  ["M7 3 H14 L18 7 V21 H7Z M14 3 V7 H18 M10 12 H15 M10 16 H15", "Signed papers", "A signed invoice when you pay and a signed waybill with the goods."],
] as const;

/** Why buy from us, as a row of cards. */
export function Promises() {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {PROMISES.map(([icon, title, text]) => (
        <li key={title} className="card lift !p-6">
          <span className="icon-tile flex h-11 w-11 items-center justify-center rounded-xl">
            <Icon d={icon} className="h-5 w-5" />
          </span>
          <h3 className="mt-4 font-bold">{title}</h3>
          <p className="soft mt-1 text-sm leading-relaxed">{text}</p>
        </li>
      ))}
    </ul>
  );
}

/** The closing call to order, on every page. */
export function OrderBand({ site, href = "/#order" }: { site: Site; href?: string }) {
  return (
    <section className="wrap py-16 md:py-24">
      <div className="cta-band relative overflow-hidden rounded-3xl px-6 py-12 text-white sm:px-12 md:py-16">
        <div className="grid items-center gap-8 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <h2 className="text-3xl font-bold tracking-tight [text-wrap:balance] sm:text-4xl">Ready to place an order?</h2>
            <p className="mt-3 max-w-xl text-lg text-white/75">Make your list and send it, or call us. We confirm every order by phone before you pay.</p>
          </div>
          <div className="flex flex-wrap gap-3 lg:justify-end">
            <a href={href} className="btn bg-white px-6 py-3 font-semibold text-[#2e1065] hover:bg-white/90">Make your list</a>
            <a href={telephone(site.hotlines[0])} className="btn border border-white/30 px-6 py-3 text-white hover:bg-white/10">Call {site.hotlines[0]}</a>
            <a href={COMPANY.whatsapp} target="_blank" rel="noopener noreferrer" className="btn inline-flex items-center gap-2 bg-[#25D366] px-6 py-3 font-semibold text-[#0b2e17] hover:brightness-105">
              <WhatsAppIcon className="h-5 w-5" /> WhatsApp
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

const CHAT = "M12 3 a9 9 0 0 0 -7.8 13.5 L3 21 l4.6 -1.2 A9 9 0 1 0 12 3Z M8.8 7.8 c.3 -.3 .8 -.3 1 .1 l.9 1.8 c.1 .3 0 .6 -.2 .8 l-.6 .6 c.6 1.3 1.6 2.3 2.9 2.9 l.6 -.6 c.2 -.2 .5 -.3 .8 -.2 l1.8 .9 c.4 .2 .4 .7 .1 1 l-.8 .8 c-.6 .6 -1.6 .7 -2.4 .3 c-2.2 -1.1 -3.9 -2.8 -5 -5 c-.4 -.8 -.3 -1.8 .3 -2.4Z";

/** Chat with us on WhatsApp. */
export function WhatsAppIcon({ className = "h-6 w-6" }: { className?: string }) {
  return <Icon d={CHAT} className={className} />;
}

/** A round green button in the corner of every page. */
export function WhatsAppFloat() {
  return (
    <a
      href={COMPANY.whatsapp}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp"
      className="group fixed bottom-36 right-4 z-40 flex items-center gap-2 rounded-full bg-[#25D366] p-3.5 text-[#0b2e17] shadow-[0_12px_30px_-8px_rgba(37,211,102,0.7)] ring-1 ring-white/20 transition-transform hover:scale-105 md:bottom-6 md:right-6 md:px-5 print:hidden"
    >
      <WhatsAppIcon className="h-6 w-6" />
      <span className="hidden text-sm font-bold md:inline">Chat on WhatsApp</span>
    </a>
  );
}
