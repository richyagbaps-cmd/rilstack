import { Analytics } from "@vercel/analytics/next";
import Image from "next/image";
import Link from "next/link";
import { COMPANY } from "../company";
import { Nav } from "./nav.tsx";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="desk site flex min-h-screen flex-col bg-surface">
      <header className="site-header sticky top-0 z-30 border-b border-line">
        <div className="wrap flex h-16 items-center justify-between gap-6">
          <Link href="/" className="flex items-center gap-3">
            <Image src="/icons/rick-investments-badge.png" alt="" width={36} height={36} priority className="rounded-full" />
            <span className="font-bold leading-tight">{COMPANY.name}</span>
          </Link>
          <Nav />
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-deep pb-20 text-white md:pb-0">
        <div className="wrap grid gap-8 py-12 text-sm text-white/80 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-base font-bold text-white">{COMPANY.name}</p>
            <p className="mt-2 max-w-sm">A consumables trading company in Lagos, Nigeria. Registered with the Corporate Affairs Commission, RC {COMPANY.rc}.</p>
          </div>
          <div>
            <p className="font-semibold text-white">Office</p>
            <p className="mt-2">{COMPANY.address}</p>
          </div>
          <div>
            <p className="font-semibold text-white">Contact</p>
            <p className="mt-2">
              <a href={COMPANY.phoneHref} className="hover:text-white hover:underline">{COMPANY.phone}</a>
              <br />
              <a href={`mailto:${COMPANY.email}`} className="break-words hover:text-white hover:underline">{COMPANY.email}</a>
            </p>
          </div>
          <div>
            <p className="font-semibold text-white">Staff</p>
            <p className="mt-2 space-y-1">
              <Link href="/app" className="block hover:text-white hover:underline">Download the staff app</Link>
              <Link href="/staff" className="block hover:text-white hover:underline">Staff login</Link>
            </p>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="wrap flex flex-wrap justify-between gap-x-8 gap-y-3 py-5 text-sm text-white/70">
            <p>&copy; {new Date().getFullYear()} {COMPANY.name}</p>
            <nav className="flex gap-6" aria-label="Legal">
              <Link href="/terms" className="hover:text-white hover:underline">Terms</Link>
              <Link href="/privacy" className="hover:text-white hover:underline">Privacy</Link>
            </nav>
          </div>
        </div>
      </footer>
      <Analytics />
    </div>
  );
}
