import { Analytics } from "@vercel/analytics/next";
import Image from "next/image";
import Link from "next/link";
import { COMPANY } from "../company";
import { getSite, mapLink, telephone, whatsapp } from "../site-content.ts";
import { Nav } from "./nav.tsx";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const site = await getSite();
  const foot = "text-[color:var(--text-secondary)] hover:text-ink hover:underline";
  return (
    <div className="desk site flex min-h-screen flex-col bg-canvas">
      <header className="site-header sticky top-0 z-30">
        <div className="wrap relative flex h-12 items-center justify-between gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <Image src="/images/rick-investments-logo-white.png" alt="" width={35} height={36} priority className="h-9 w-auto" />
            <span className="text-sm font-semibold leading-tight">{COMPANY.name}</span>
          </Link>
          <div className="flex items-center gap-3 md:gap-7">
            <Nav />
            <a href={telephone(site.hotlines[0])} className="btn bg-brand !px-4 !py-1.5 text-[0.8125rem] text-onbrand">Call to order</a>
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-surface text-[0.8125rem] leading-relaxed">
        <div className="wrap grid gap-8 py-12 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <p className="flex items-center gap-3 font-semibold">
              <Image src="/images/rick-investments-logo-white.png" alt="" width={58} height={60} className="h-14 w-auto" />
              {COMPANY.name}
            </p>
            <p className="soft mt-3 max-w-sm">
              A consumables trading company in Lagos, Nigeria. Registered with the Corporate Affairs Commission, RC {COMPANY.rc}. Every product we sell is registered with NAFDAC; registration can be checked in person at our office.
            </p>
            <p className="soft mt-3 max-w-sm">Prices on this site are a guide. Every order is confirmed by phone before you pay. We never ask for card details online.</p>
          </div>
          <div>
            <p className="font-semibold">Shop</p>
            <ul className="mt-3 space-y-2">
              <li><Link href="/products" className={foot}>Products and prices</Link></li>
              <li><Link href="/services" className={foot}>What we do</Link></li>
              <li><Link href="/delivery" className={foot}>Delivery rates</Link></li>
              <li><Link href="/#order" className={foot}>Build your list</Link></li>
              <li><Link href="/about" className={foot}>About us</Link></li>
            </ul>
          </div>
          <div>
            <p className="font-semibold">Contact</p>
            <ul className="mt-3 space-y-2">
              {site.hotlines.map((n) => (
                <li key={n}><a href={telephone(n)} className={foot}>{n}</a></li>
              ))}
              {site.whatsapp && <li><a href={whatsapp(site.whatsapp)} target="_blank" rel="noopener noreferrer" className={foot}>WhatsApp {site.whatsapp}</a></li>}
              <li><a href={`mailto:${site.email}`} className={`break-all ${foot}`}>{site.email}</a></li>
              <li><a href={mapLink(site.address)} target="_blank" rel="noopener noreferrer" className={foot}>{site.address}</a></li>
            </ul>
          </div>
          <div>
            <p className="font-semibold">Company</p>
            <ul className="mt-3 space-y-2">
              <li className="soft">RC {COMPANY.rc}</li>
              <li className="soft">NAFDAC registered products</li>
              <li><Link href="/privacy" className={foot}>Privacy note</Link></li>
              <li><Link href="/terms" className={foot}>Terms</Link></li>
              <li><Link href="/credits" className={foot}>Photo credits</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="wrap flex flex-wrap justify-between gap-x-8 gap-y-3 py-5 text-[color:var(--text-tertiary)]">
            <p>Copyright &copy; {new Date().getFullYear()} {COMPANY.name}. All rights reserved.</p>
            <p className="flex gap-5">
              <Link href="/app" className="hover:text-ink hover:underline">Staff app</Link>
              <Link href="/staff" className="hover:text-ink hover:underline">Staff login</Link>
            </p>
          </div>
        </div>
      </footer>
      <Analytics />
    </div>
  );
}
