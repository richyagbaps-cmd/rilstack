import type { Metadata } from "next";
import { EXTRAS, LAGOS, QUALIFYING, STATES } from "../../../lib/delivery.ts";
import { getSite } from "../../site-content.ts";
import { OrderBand, PageHead, SectionHead } from "../sections.tsx";

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "Delivery rates",
  description: "Delivery rates per carton and per bag, anywhere in Lagos and to every state in Nigeria.",
};

const n = (naira: number) => `₦${naira.toLocaleString("en-NG")}`;

const TERMS = [
  ["Qualifying load", `The rates apply to ${QUALIFYING.carton} cartons or ${QUALIFYING.bag} bags or more.`],
  ["Smaller loads", `Below that, the rate doubles. For example, 15 cartons to Lagos is 15 × (${n(LAGOS.carton)} × 2) = ${n(15 * LAGOS.carton * 2)}; 10 bags to Borno is 10 × (₦14,400 × 2) = ₦288,000.`],
  ["Pickup", "Free. It shows on your invoice as “Pickup — ₦0”, whatever the quantity."],
  ["Waiting time", `${EXTRAS.waitingFreeHours} hour free at delivery, then ${n(EXTRAS.waitingPerHour)} for each hour after.`],
  ["Failed delivery", `If you are not available or refuse the goods, ${EXTRAS.failedShare * 100}% of the delivery fee is charged.`],
  ["Night or weekend", `Plus ${EXTRAS.nightWeekend * 100}%.`],
  ["Extra stop", `Plus ${n(EXTRAS.extraStop)} for each extra stop on a trip to several customers.`],
  ["Returning rejected goods", "The delivery fee is charged again."],
];

export default async function Delivery() {
  const site = await getSite();
  const th = "py-3 pr-4 text-left text-xs font-semibold uppercase tracking-wider text-[color:var(--text-secondary)]";
  return (
    <>
      <PageHead title="Delivery">Per carton and per bag, anywhere in Lagos and to every state. The fee shows on your order, and we confirm it when we call.</PageHead>

      <section className="bg-canvas">
        <div className="wrap pb-20 md:pb-28">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-[18px] bg-deep p-7 sm:col-span-1">
              <p className="eyebrow">Lagos, flat rate</p>
              <p className="mt-3 text-[1.0625rem]">Anywhere in Lagos</p>
            </div>
            <div className="rounded-[18px] bg-deep p-7">
              <p className="eyebrow">Per carton</p>
              <p className="mt-2 text-4xl font-semibold tabular-nums">{n(LAGOS.carton)}</p>
            </div>
            <div className="rounded-[18px] bg-deep p-7">
              <p className="eyebrow">Per bag</p>
              <p className="mt-2 text-4xl font-semibold tabular-nums">{n(LAGOS.bag)}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-deep">
        <div className="wrap py-20 md:py-28">
          <div className="mb-10">
            <SectionHead title="Outside Lagos." sub="Per state, delivered to the state capital or nearby." />
          </div>
          <div className="overflow-x-auto rounded-[18px] bg-canvas px-6 sm:px-8">
            <table className="w-full min-w-[32rem] text-[0.9375rem]">
              <thead className="border-b border-white/10">
                <tr>
                  <th className={th}>State</th>
                  <th className={th}>Capital</th>
                  <th className={`${th} text-right`}>Per carton</th>
                  <th className={`${th} !pr-0 text-right`}>Per bag</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {STATES.map((s) => (
                  <tr key={s.state}>
                    <td className="py-3 pr-4 font-semibold">{s.state}</td>
                    <td className="soft py-3 pr-4">{s.capital}</td>
                    <td className="py-3 pr-4 text-right tabular-nums">{n(s.carton)}</td>
                    <td className="py-3 text-right tabular-nums">{n(s.bag)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="bg-canvas">
        <div className="wrap py-20 md:py-28">
          <div className="mb-10">
            <SectionHead title="Delivery terms." />
          </div>
          <dl className="max-w-3xl divide-y divide-white/10 rounded-[18px] bg-deep px-6 sm:px-8">
            {TERMS.map(([term, text]) => (
              <div key={term} className="py-5">
                <dt className="eyebrow">{term}</dt>
                <dd className="mt-1 text-[1.0625rem]">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <OrderBand site={site} />
    </>
  );
}
