"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const LINKS = [
  ["/", "Home"],
  ["/services", "What we do"],
  ["/products", "Products"],
  ["/delivery", "Delivery"],
  ["/about", "About"],
  ["/contact", "Contact"],
];

/** Small links along the top on a computer; behind a menu button on a phone. */
export function Nav() {
  const path = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => menu.current?.removeAttribute("open"), [path]);
  const links = (className: string) =>
    LINKS.map(([href, label]) => (
      <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className={className}>
        {label}
      </Link>
    ));
  return (
    <>
      <nav aria-label="Main" className="hidden items-center gap-7 md:flex">
        {links("text-[0.8125rem] text-[color:var(--text-secondary)] transition-colors hover:text-ink aria-[current]:text-ink")}
      </nav>
      <details ref={menu} className="group md:hidden">
        <summary aria-label="Menu" className="grid h-10 w-10 cursor-pointer list-none place-items-center rounded-full hover:bg-white/10 [&::-webkit-details-marker]:hidden">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M4 8 H20 M4 16 H20" className="group-open:hidden" />
            <path d="M6 6 L18 18 M18 6 L6 18" className="hidden group-open:block" />
          </svg>
        </summary>
        <nav aria-label="Main" className="absolute inset-x-0 top-full border-b border-white/10 bg-black px-6 pb-6 pt-2">
          {links("block border-b border-white/10 py-4 text-lg last:border-0 aria-[current]:text-accent")}
        </nav>
      </details>
    </>
  );
}
