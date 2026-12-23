import { telephone } from "../site-content.ts";
import type { Site } from "../../lib/catalog.ts";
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
      <div className="card lift !p-6 md:col-span-2">
        <dt className="soft text-sm font-semibold">Call us</dt>
        {site.hotlines.map((number) => (
          <dd key={number} className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-3">
            <a href={telephone(number)} className="whitespace-nowrap text-2xl font-bold tracking-tight hover:underline sm:text-3xl">
              {number}
            </a>
            <CopyNumber number={number} />
          </dd>
        ))}
      </div>
      <div className="card !p-6">
        <dt className="soft text-sm font-semibold">Office</dt>
        <dd className="mt-2">
          {site.address}
          <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(site.address)}`} className="link mt-2 block" rel="noopener">
            Find us on the map
          </a>
        </dd>
      </div>
      <div className="card !p-6">
        <dt className="soft text-sm font-semibold">Email</dt>
        <dd className="mt-2 break-words">
          <a href={`mailto:${site.email}`} className="link">{site.email}</a>
        </dd>
      </div>
      {site.hours && (
        <div className="card !p-6">
          <dt className="soft text-sm font-semibold">Opening hours</dt>
          <dd className="mt-2 whitespace-pre-line">{site.hours}</dd>
        </div>
      )}
    </dl>
  );
}
