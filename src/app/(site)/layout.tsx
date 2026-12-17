import { Analytics } from "@vercel/analytics/next";
import Image from "next/image";
import Link from "next/link";
import { COMPANY } from "../company";
import { Nav } from "./nav.tsx";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col">
      <header className="absolute inset-x-0 top-0 z-30">
        <div className="wrap flex items-center justify-between gap-6 py-4">
          <Link href="/" className="flex items-center gap-3">
            <span className="overflow-hidden rounded-full bg-white p-1">
              <Image src="/icons/rick-investments-badge.png" alt="" width={44} height={44} priority />
            </span>
            <span className="font-fat leading-tight sm:text-lg">{COMPANY.name}</span>
          </Link>
          <Nav />
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-ink pb-24 text-white md:pb-0">
        <div className="wrap flex flex-wrap justify-between gap-x-8 gap-y-4 py-8 text-sm">
          <p>
            &copy; {new Date().getFullYear()} {COMPANY.name}. RC {COMPANY.rc}
          </p>
          <nav className="flex gap-6 font-bold" aria-label="Legal">
            <Link href="/terms" className="hover:underline">
              Terms
            </Link>
            <Link href="/privacy" className="hover:underline">
              Privacy
            </Link>
          </nav>
        </div>
      </footer>
      <Analytics />
    </div>
  );
}
