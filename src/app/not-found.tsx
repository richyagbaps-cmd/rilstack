import Image from "next/image";
import Link from "next/link";
import { COMPANY } from "./company.ts";

export default function NotFound() {
  return (
    <main className="desk hero grid-lines relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-canvas px-6 py-16 text-center">
      <div className="relative">
        <Link href="/" className="mx-auto inline-flex items-center gap-3 font-bold">
          <Image src="/images/rick-investments-logo-white.png" alt="" width={58} height={60} className="h-14 w-auto" />
          {COMPANY.name}
        </Link>
        <p className="mt-12 text-7xl font-bold tracking-tight text-gradient sm:text-8xl">404</p>
        <h1 className="headline mt-4">Page not found</h1>
        <p className="soft mx-auto mt-3 max-w-md text-lg">This page doesn&apos;t exist or has been moved. These will get you back on track.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/" className="btn bg-brand text-onbrand">Go to the home page</Link>
          <Link href="/products" className="btn border border-line bg-surface text-ink">See our products</Link>
          <Link href="/contact" className="btn border border-line bg-surface text-ink">Contact us</Link>
        </div>
      </div>
    </main>
  );
}
