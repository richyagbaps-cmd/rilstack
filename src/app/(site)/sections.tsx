import type { CSSProperties } from "react";
import { telephone } from "../site-content.ts";
import type { Site } from "../../lib/catalog.ts";
import { Sticker, Truck, type Character } from "../stickers.tsx";
import { CopyNumber } from "./copy-number.tsx";

export const Awning = ({ colour }: { colour: string }) => (
  <div className="awning" style={{ "--edge": colour } as CSSProperties} />
);

/** A row of stickers standing on the bottom edge of their box. */
function Crowd({ cast, className }: { cast: Character[]; className: string }) {
  return (
    <div className={`flex items-end justify-center ${className}`}>
      {cast.map((name, i) => (
        <div key={i} className="hop -mx-[2.5%]" style={{ "--n": i, width: i % 2 ? "27%" : "36%" } as CSSProperties}>
          <Sticker name={name} />
        </div>
      ))}
    </div>
  );
}

/** The coloured heading at the top of every inner page. */
export function PageHead({
  title, children, panel, edge, cast,
}: {
  title: string; children?: React.ReactNode; panel: string; edge: string; cast: Character[];
}) {
  return (
    <div className="relative z-10">
      <div className={`scene overflow-hidden ${panel}`}>
        <div className="wrap grid items-end gap-6 pt-28 md:grid-cols-[1.3fr_1fr] md:pt-32">
          <div className="pb-4 md:pb-14">
            <h1 className="headline md:text-7xl">{title}</h1>
            {children && <div className="mt-5 max-w-xl text-xl">{children}</div>}
          </div>
          <Crowd cast={cast} className="mx-auto -mb-2 w-full max-w-sm md:max-w-none" />
        </div>
      </div>
      <Awning colour={edge} />
    </div>
  );
}

const KINDS: { words: RegExp; panel: string; cast: Character[]; field?: boolean }[] = [
  { words: /fish|seafood/i, panel: "bg-sky", cast: ["mackerel", "croaker", "stockfish", "herring"] },
  { words: /supplement|vitamin|health/i, panel: "bg-pink", cast: ["bottle", "nut", "bottle"] },
  { words: /packa|packed|tin|carton|processed food/i, panel: "bg-peach", cast: ["box", "can", "box", "can"] },
  { words: /contract|field|land/i, panel: "bg-maize", cast: [], field: true },
  { words: /agric|farm|produce|maize|crop/i, panel: "bg-leaf", cast: ["corn", "plantain", "corn", "nut"] },
  { words: /./, panel: "bg-tomato", cast: ["sack", "onion", "yam", "pepper"] },
];

function Farm() {
  return (
    <div className="relative">
      <svg viewBox="0 0 420 230" className="block h-auto w-full" aria-hidden="true">
        <g className="hop" style={{ transformOrigin: "320px 70px" }}>
          <circle cx="320" cy="70" r="46" fill="#ff5a36" stroke="#fff" strokeWidth="9" />
          <circle cx="306" cy="66" r="5" fill="#2b0f3a" />
          <circle cx="334" cy="66" r="5" fill="#2b0f3a" />
          <path d="M311 80 q9 10 18 0" stroke="#2b0f3a" strokeWidth="4" fill="none" strokeLinecap="round" />
        </g>
        <path d="M0 120 Q110 70 220 112 T420 100 V230 H0Z" fill="#12a150" />
        <path d="M0 140 H420 V230 H0Z" fill="#0a7a3b" />
        {[-300, -190, -105, -35, 35, 105, 190, 300].map((x) => (
          <path key={x} d={`M${210 + x * 0.3} 140 L${210 + x} 230`} stroke="#5fdc93" strokeWidth="6" />
        ))}
      </svg>
      <div className="absolute bottom-[6%] left-[8%] w-[46%]">
        <div className="hop" style={{ "--n": 1 } as CSSProperties}>
          <Truck />
        </div>
      </div>
    </div>
  );
}

/** Big panels that slide over one another as you scroll, like cards being dealt. */
export function Services({ site }: { site: Site }) {
  return (
    <ul className="space-y-5">
      {site.services.map((service, i) => {
        const kind = KINDS.find((k) => k.words.test(service.title)) ?? KINDS.at(-1)!;
        return (
          <li
            key={service.title}
            className={`scene sticky grid overflow-hidden rounded-[2.5rem] md:min-h-[25rem] md:grid-cols-[1fr_1.15fr] ${kind.panel}`}
            style={{ top: `${1 + Math.min(i, 6) * 0.9}rem` }}
          >
            <div className="p-7 pb-2 md:p-12">
              <h3 className="headline">{service.title}</h3>
              {service.text && <p className="mt-4 max-w-sm text-xl">{service.text}</p>}
            </div>
            <div className="flex flex-col justify-end">
              {kind.field ? <Farm /> : <Crowd cast={kind.cast} className="px-6 pb-5 pt-10 md:pb-8" />}
            </div>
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
    <div>
      <div className="overflow-hidden pt-4">
        <div className="drive">
          <Truck className="w-32 md:w-36" />
        </div>
      </div>
      <div className="road -mt-1" />
      <ol className="mt-8 grid gap-x-8 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map(([title, text], i) => (
          <li key={title} className="flex gap-5 sm:block">
            <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full font-fat text-3xl ${["bg-maize", "bg-pink", "bg-tomato", "bg-leaf"][i]}`} aria-hidden="true">
              {i + 1}
            </span>
            <div>
              <h3 className="font-fat text-2xl sm:mt-4">{title}</h3>
              <p className="mt-1.5 text-lg leading-relaxed">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Contact({ site }: { site: Site }) {
  return (
    <dl className="grid gap-x-12 gap-y-10 text-lg md:grid-cols-2">
      <div className="md:col-span-2">
        <dt className="text-xl font-bold">Call us</dt>
        {site.hotlines.map((number) => (
          <dd key={number} className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-4">
            <a href={telephone(number)} className="whitespace-nowrap font-fat text-[2.1rem] leading-none underline-offset-8 hover:underline sm:text-6xl">
              {number}
            </a>
            <CopyNumber number={number} />
          </dd>
        ))}
      </div>
      <div>
        <dt className="font-fat text-2xl">Office</dt>
        <dd className="mt-2">
          {site.address}
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(site.address)}`}
            className="link mt-2 block"
            rel="noopener"
          >
            Find us on the map
          </a>
        </dd>
      </div>
      <div>
        <dt className="font-fat text-2xl">Email</dt>
        <dd className="mt-2 break-words">
          <a href={`mailto:${site.email}`} className="link">
            {site.email}
          </a>
        </dd>
      </div>
      {site.hours && (
        <div>
          <dt className="font-fat text-2xl">Opening hours</dt>
          <dd className="mt-2 whitespace-pre-line">{site.hours}</dd>
        </div>
      )}
    </dl>
  );
}
