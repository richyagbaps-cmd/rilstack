import Image from "next/image";
import { COMPANY } from "./company";

const SERVICES = [
  {
    title: "Raw food items",
    text: "Unprocessed food items, traded in their raw form.",
  },
  {
    title: "Packaged food items",
    text: "Food items that are packed and ready for sale.",
  },
  {
    title: "Medicines and supplements",
    text: "Medicines and health supplements.",
  },
  {
    title: "Agricultural products",
    text: "General agricultural products.",
  },
  {
    title: "Field contracts",
    text: "All kinds of field-related contracts.",
  },
];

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
            We trade food, medicines, supplements and agricultural products, and
            take on field contracts. Based in Okota, Lagos.
          </p>
          <a
            href={`mailto:${COMPANY.email}`}
            className="mt-9 inline-block rounded-lg bg-[#1b3f5f] px-6 py-3 font-semibold text-white hover:bg-[#1b2f4b]"
          >
            Email us
          </a>
        </div>
      </section>

      <section id="services" className="bg-slate-50">
        <div className="mx-auto max-w-5xl px-6 py-16">
          <h2 className="text-2xl font-bold">What we do</h2>
          <ul className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map((service) => (
              <li key={service.title}>
                <h3 className="text-lg font-semibold">{service.title}</h3>
                <p className="mt-2 leading-relaxed text-slate-600">
                  {service.text}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="contact">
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
