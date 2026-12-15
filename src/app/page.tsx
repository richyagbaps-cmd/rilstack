import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Rick Investments Limited",
  description:
    "Rick Investments Limited is a Nigerian company focused on budgeting, saving and investing. Lagos, Nigeria.",
};

const EMAIL = "rickinvestmentslimited@gmail.com";

const SERVICES = [
  {
    title: "Budgeting",
    text: "Plan where your money goes, set limits and keep track of your goals.",
  },
  {
    title: "Saving",
    text: "Put money aside for a goal and keep it there until the date you choose.",
  },
  {
    title: "Investing",
    text: "Mutual funds, fixed-income securities and shares. All investments carry risk.",
  },
];

export default function Home() {
  return (
    <div className="min-h-screen bg-white text-[#1b2f4b]">
      <header className="border-b border-slate-200">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <Image
              src="/icons/rick-investments-badge.png"
              alt=""
              width={44}
              height={44}
              priority
            />
            <span className="font-bold leading-tight sm:text-lg">
              Rick Investments Limited
            </span>
          </div>
          <nav className="flex gap-6 text-sm font-medium" aria-label="Main">
            <a href="#services" className="hidden hover:underline sm:block">
              What we do
            </a>
            <a href="#contact" className="hover:underline">
              Contact
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto flex max-w-5xl flex-col items-center gap-12 px-6 py-14 text-center md:flex-row-reverse md:justify-between md:py-24 md:text-left">
          <Image
            src="/images/rick-investments-logo.png"
            alt="Rick Investments Limited, established 2024"
            width={871}
            height={900}
            className="h-auto w-64 md:w-80"
            priority
          />
          <div>
            <h1 className="max-w-2xl text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">
              Your wealth.
              <br />
              Your rules.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600">
              Rick Investments Limited helps Nigerians budget, save and invest
              with confidence.
            </p>
            <a
              href={`mailto:${EMAIL}`}
              className="mt-9 inline-block rounded-lg bg-[#1b3f5f] px-6 py-3 font-semibold text-white hover:bg-[#1b2f4b]"
            >
              Email us
            </a>
          </div>
        </section>

        <section id="services" className="bg-slate-50">
          <div className="mx-auto max-w-5xl px-6 py-16">
            <h2 className="text-2xl font-bold">What we do</h2>
            <div className="mt-8 grid gap-10 sm:grid-cols-3">
              {SERVICES.map((service) => (
                <div key={service.title}>
                  <h3 className="text-lg font-semibold">{service.title}</h3>
                  <p className="mt-2 leading-relaxed text-slate-600">
                    {service.text}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="contact" className="mx-auto max-w-5xl px-6 py-16">
          <h2 className="text-2xl font-bold">Contact</h2>
          <dl className="mt-8 grid gap-8 sm:grid-cols-3">
            <div>
              <dt className="text-sm text-slate-500">Email</dt>
              <dd className="mt-1 break-words font-medium">
                <a href={`mailto:${EMAIL}`} className="hover:underline">
                  {EMAIL}
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-sm text-slate-500">Phone</dt>
              <dd className="mt-1 font-medium">
                <a href="tel:+2348116883025" className="hover:underline">
                  +234 811 688 3025
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-sm text-slate-500">Office</dt>
              <dd className="mt-1 font-medium">
                Plot 233 Ago Palace Way, Okota, Lagos, Nigeria
              </dd>
            </div>
          </dl>
        </section>
      </main>

      <footer className="border-t border-slate-200">
        <div className="mx-auto flex max-w-5xl flex-wrap justify-between gap-4 px-6 py-6 text-sm text-slate-600">
          <p>
            &copy; {new Date().getFullYear()} Rick Investments Limited. RC
            7875041
          </p>
          <div className="flex gap-6">
            <Link href="/terms" className="hover:underline">
              Terms
            </Link>
            <Link href="/privacy" className="hover:underline">
              Privacy
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
