import { telephone } from "../site-content.ts";
import type { Site } from "../../lib/catalog.ts";
import { drawingFor } from "./goods.tsx";

/** The yellow heading at the top of every inner page. */
export function PageHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="bg-maize">
      <div className="mx-auto max-w-6xl px-6 pb-12 pt-10 md:pb-16 md:pt-14">
        <h1 className="font-slab text-4xl font-extrabold md:text-6xl">{title}</h1>
        {children && <div className="mt-4 max-w-xl text-lg">{children}</div>}
      </div>
      <div className="seam" />
    </div>
  );
}

// Two wide panels, then rows of three; a leftover pair or single fills its row.
function span(i: number, count: number) {
  if (i < 2) return count === 1 ? "md:col-span-6" : "md:col-span-3";
  const inRow = count - 2 - Math.floor((i - 2) / 3) * 3;
  return inRow >= 3 ? "md:col-span-2" : inRow === 2 ? "md:col-span-3" : "md:col-span-6";
}

export function Services({ site }: { site: Site }) {
  return (
    <ul className="grid gap-4 md:grid-cols-6">
      {site.services.map((service, i) => {
        const { art: Drawing, panel } = drawingFor(service.title);
        return (
          <li key={service.title} className={`flex flex-col justify-between rounded-lg p-7 ${panel} ${span(i, site.services.length)}`}>
            <div>
              <h3 className="font-slab text-2xl font-bold">{service.title}</h3>
              {service.text && <p className="mt-2 max-w-sm text-lg">{service.text}</p>}
            </div>
            <div className="ml-auto mt-8 w-full max-w-[17rem]">
              <Drawing />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const STEPS = [
  ["Call or visit", "Tell us what you need and how much. You can also order through our field staff."],
  ["We confirm", "We check the goods and agree the items and prices with you."],
  ["You pay", "Pay by transfer, POS or cash. You get a signed invoice."],
  ["You receive", "We deliver with a signed waybill, or you collect from us."],
];

export function Steps() {
  return (
    <ol className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
      {STEPS.map(([title, text], i) => (
        <li key={title} className="border-t-4 border-ink pt-4">
          <span className="font-slab text-5xl font-extrabold text-clay" aria-hidden="true">
            {i + 1}
          </span>
          <h3 className="mt-3 text-xl font-bold">{title}</h3>
          <p className="mt-1 text-lg leading-relaxed text-slate-700">{text}</p>
        </li>
      ))}
    </ol>
  );
}

export function Contact({ site }: { site: Site }) {
  return (
    <dl className="grid gap-x-12 gap-y-8 text-lg md:grid-cols-2">
      <div className="md:col-span-2">
        <dt>Call us</dt>
        {site.hotlines.map((number) => (
          <dd key={number} className="mt-1 font-slab text-3xl font-bold md:text-5xl">
            <a href={telephone(number)} className="underline-offset-8 hover:underline">
              {number}
            </a>
          </dd>
        ))}
      </div>
      <div>
        <dt className="font-bold">Office</dt>
        <dd className="mt-1">
          {site.address}
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(site.address)}`}
            className="mt-1 block underline underline-offset-4"
            rel="noopener"
          >
            Find us on the map
          </a>
        </dd>
      </div>
      <div>
        <dt className="font-bold">Email</dt>
        <dd className="mt-1 break-words">
          <a href={`mailto:${site.email}`} className="underline underline-offset-4">
            {site.email}
          </a>
        </dd>
      </div>
      {site.hours && (
        <div>
          <dt className="font-bold">Opening hours</dt>
          <dd className="mt-1 whitespace-pre-line">{site.hours}</dd>
        </div>
      )}
    </dl>
  );
}
