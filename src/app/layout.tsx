import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import Image from "next/image";
import Link from "next/link";
import { COMPANY } from "./company";
import "../styles/globals.css";

export const metadata: Metadata = {
  title: { default: COMPANY.name, template: `%s | ${COMPANY.name}` },
  description: `${COMPANY.name}, a consumables trading company in Lagos, Nigeria. Food, medicines, supplements, agricultural products and field contracts.`,
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col">
        <header className="border-b border-slate-200">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
            <Link href="/" className="flex items-center gap-3">
              <Image
                src="/icons/rick-investments-badge.png"
                alt=""
                width={44}
                height={44}
                priority
              />
              <span className="font-bold leading-tight sm:text-lg">
                {COMPANY.name}
              </span>
            </Link>
            <nav className="flex gap-6 text-sm font-medium" aria-label="Main">
              <Link
                href="/#services"
                className="hidden hover:underline sm:block"
              >
                What we do
              </Link>
              <Link href="/#contact" className="hover:underline">
                Contact
              </Link>
            </nav>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="border-t border-slate-200">
          <div className="mx-auto flex max-w-5xl flex-wrap justify-between gap-4 px-6 py-6 text-sm text-slate-600">
            <p>
              &copy; {new Date().getFullYear()} {COMPANY.name}. RC {COMPANY.rc}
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
        <Analytics />
      </body>
    </html>
  );
}
