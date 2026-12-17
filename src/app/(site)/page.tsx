import Image from "next/image";
import { getSite, telephone } from "../site-content.ts";
import { Pit } from "./pit.tsx";
import { Awning, Contact, Services, Steps } from "./sections.tsx";
import { Shop } from "./shop.tsx";

export const revalidate = 3600;

export default async function Home() {
  const site = await getSite();
  return (
    <>
      <section className="relative z-10">
        <div className="relative min-h-[46rem] overflow-hidden bg-maize md:min-h-[max(46rem,100svh)]">
          <Pit />
          <div className="wrap pointer-events-none relative pt-28 text-center md:pt-32">
            <h1 className="font-fat text-[3.1rem] leading-[0.95] sm:text-7xl lg:text-[6rem]">
              From farm to market,{" "}
              <span className="mt-5 inline-block -rotate-2 sm:mt-4 whitespace-nowrap rounded-[1.6rem] bg-tomato px-5 pb-3 pt-2 ring-8 ring-white">
                no wahala
              </span>
            </h1>
            <p className="mx-auto mt-8 max-w-xl text-xl leading-relaxed">{site.intro}</p>
            <div className="mt-7 flex flex-wrap justify-center gap-3 text-lg">
              <a href={telephone(site.hotlines[0])} className="btn pointer-events-auto bg-ink text-white">
                Call {site.hotlines[0]}
              </a>
              <a href="#order" className="btn pointer-events-auto bg-white">
                See prices and order
              </a>
            </div>
          </div>
        </div>
        <Awning colour="#ffc21a" />
      </section>

      <Shop />

      <section className="wrap pb-20 pt-24 md:pb-28 md:pt-32">
        <h2 className="headline mb-10">What we trade</h2>
        <Services site={site} />
      </section>

      <section className="bg-[#d3efff]">
        <div className="wrap pb-20 pt-28 md:pb-28 md:pt-36">
          <h2 className="headline mb-6">How to order</h2>
          <Steps />
        </div>
      </section>

      <section className="bg-pink">
        <div className="wrap grid items-center gap-12 py-20 md:py-28 lg:grid-cols-[1fr_auto]">
          <div>
            <h2 className="sr-only">Contact</h2>
            <Contact site={site} />
          </div>
          <div className="mx-auto w-56 rotate-6 overflow-hidden rounded-full bg-white p-9 lg:w-72">
            <Image src="/images/rick-investments-logo.png" alt="" width={871} height={900} className="h-auto w-full" />
          </div>
        </div>
      </section>
    </>
  );
}
