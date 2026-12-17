import Image from "next/image";
import Link from "next/link";
import { getSite, telephone } from "../site-content.ts";
import { Contact, Services } from "./sections.tsx";

export const revalidate = 3600;

export default async function Home() {
  const site = await getSite();
  return (
    <>
      <section className="mx-auto flex max-w-5xl flex-col items-center gap-12 px-6 py-14 text-center md:flex-row-reverse md:justify-between md:py-24 md:text-left">
        <Image
          src="/images/rick-investments-logo.png"
          alt=""
          width={871}
          height={900}
          className="h-auto w-64 md:w-80"
          priority
        />
        <div>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">
            Rick Investments
            <br />
            Limited
          </h1>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-slate-600">{site.intro}</p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-x-6 gap-y-4 md:justify-start">
            <a
              href={telephone(site.hotlines[0])}
              className="rounded-lg bg-[#1b3f5f] px-6 py-3 font-semibold text-white hover:bg-[#1b2f4b]"
            >
              Call {site.hotlines[0]}
            </a>
            <Link href="/products" className="font-semibold underline">
              See our products
            </Link>
          </div>
        </div>
      </section>

      <section className="bg-slate-50">
        <div className="mx-auto max-w-5xl px-6 py-16">
          <h2 className="text-2xl font-bold">What we do</h2>
          <Services site={site} />
        </div>
      </section>

      <section>
        <div className="mx-auto max-w-5xl px-6 py-16">
          <h2 className="text-2xl font-bold">Contact</h2>
          <Contact site={site} />
        </div>
      </section>
    </>
  );
}
