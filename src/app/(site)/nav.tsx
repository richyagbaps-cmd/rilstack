"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/services", "What we do", "M4 9 L6 4 H18 L20 9 M4 9 a2.7 2.7 0 0 0 5.3 0 a2.7 2.7 0 0 0 5.4 0 a2.7 2.7 0 0 0 5.3 0 M6 13 V20 H18 V13"],
  ["/products", "Products", "M4 8 L12 4 L20 8 V16 L12 20 L4 16Z M4 8 L12 12 L20 8 M12 12 V20"],
  ["/about", "About us", "M12 12 a4 4 0 1 0 0 -8 a4 4 0 0 0 0 8Z M4 20 C5 15 19 15 20 20"],
  ["/contact", "Contact", "M6 4 H9 L11 9 L8.5 11 C9.5 13 11 14.5 13 15.5 L15 13 L20 15 V18 C20 20 18 20 17 20 C10 19 5 14 4 7 C4 5 5 4 6 4Z"],
];

/** Links along the top on a computer, and within reach of a thumb on a phone. */
export function Nav() {
  const path = usePathname();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-white/10 bg-deep px-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 text-white md:static md:flex md:gap-7 md:border-0 md:bg-transparent md:p-0 md:text-ink"
    >
      {LINKS.map(([href, label, icon]) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href ? "page" : undefined}
          className="flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-xs font-medium text-white/80 aria-[current]:bg-white/[0.14] aria-[current]:text-white md:rounded-none md:border-b-2 md:border-transparent md:px-0 md:py-5 md:text-[0.9375rem] md:text-ink/75 md:hover:text-ink md:aria-[current]:border-accent md:aria-[current]:bg-transparent md:aria-[current]:font-semibold md:aria-[current]:text-ink"
        >
          <svg viewBox="0 0 24 24" className="h-6 w-6 md:hidden" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={icon} />
          </svg>
          {label}
        </Link>
      ))}
    </nav>
  );
}
