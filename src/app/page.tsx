import Image from "next/image";
import { COMPANY } from "./company";

export default function Home() {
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
          <p className="mt-6 max-w-md text-lg leading-relaxed text-slate-600">
            A Nigerian company based in Okota, Lagos. Established 2024.
          </p>
          <a
            href={`mailto:${COMPANY.email}`}
            className="mt-9 inline-block rounded-lg bg-[#1b3f5f] px-6 py-3 font-semibold text-white hover:bg-[#1b2f4b]"
          >
            Email us
          </a>
        </div>
      </section>

      <section id="contact" className="bg-slate-50">
        <div className="mx-auto max-w-5xl px-6 py-16">
          <h2 className="text-2xl font-bold">Contact</h2>
          <dl className="mt-8 grid gap-8 sm:grid-cols-3">
            <div>
              <dt className="text-sm text-slate-600">Email</dt>
              <dd className="mt-1 break-words font-medium">
                <a href={`mailto:${COMPANY.email}`} className="hover:underline">
                  {COMPANY.email}
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-sm text-slate-600">Phone</dt>
              <dd className="mt-1 font-medium">
                <a href={COMPANY.phoneHref} className="hover:underline">
                  {COMPANY.phone}
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-sm text-slate-600">Office</dt>
              <dd className="mt-1 font-medium">{COMPANY.address}</dd>
            </div>
          </dl>
        </div>
      </section>
    </>
  );
}
