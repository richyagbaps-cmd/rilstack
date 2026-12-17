import { Analytics } from "@vercel/analytics/next";
import Image from "next/image";
import Link from "next/link";
import { COMPANY } from "../company";

const LINKS = [
  ["/services", "What we do"],
  ["/products", "Products"],
  ["/about", "About us"],
  ["/contact", "Contact"],
];

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-maize">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-6 py-4">
          <Link href="/" className="flex items-center gap-3">
            <Image
              src="/icons/rick-investments-badge.png"
              alt=""
              width={44}
              height={44}
              className="mix-blend-multiply"
              priority
            />
            <span className="font-slab font-bold leading-tight sm:text-lg">{COMPANY.name}</span>
          </Link>
          <nav className="flex flex-wrap gap-x-4 gap-y-1 text-[0.95rem] font-medium sm:gap-x-6 sm:text-base" aria-label="Main">
            {LINKS.map(([href, label]) => (
              <Link key={href} href={href} className="underline-offset-4 hover:underline">
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-ink text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-x-8 gap-y-4 px-6 py-8 text-sm">
          <p>
            &copy; {new Date().getFullYear()} {COMPANY.name}. RC {COMPANY.rc}
          </p>
          <nav className="flex gap-6" aria-label="Legal">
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
