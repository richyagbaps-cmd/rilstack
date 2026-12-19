"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const ICONS: Record<string, string> = {
  "/staff": "M4 13 L8 5 H16 L20 13 V19 H4Z M4 13 H9 L10.5 15.5 H13.5 L15 13 H20",
  "/staff/orders/new": "M12 5 V19 M5 12 H19",
  "/staff/orders": "M6 4 H18 V20 L15 18 L12 20 L9 18 L6 20Z M9.5 9 H14.5 M9.5 13 H14.5",
  "/staff/finance": "M4 20 V12 M10 20 V5 M16 20 V9 M21 20 H3",
  "/staff/reports": "M4 4 V20 H20 M7.5 15 L11.5 10.5 L14.5 13 L20 6.5",
  "/staff/commission": "M12 3.5 a8.5 8.5 0 1 0 .01 0Z M9 16 V8.5 L15 15.5 V8 M7.5 11 H16.5 M7.5 13.2 H16.5",
  "/staff/products": "M4 8 L12 4 L20 8 V16 L12 20 L4 16Z M4 8 L12 12 L20 8 M12 12 V20",
  "/staff/team": "M9 11 a3.5 3.5 0 1 0 0 -7 a3.5 3.5 0 0 0 0 7Z M3 20 C3 14.5 15 14.5 15 20 M16 4.5 a3.5 3.5 0 0 1 0 6.5 M18 15 C20.5 16 21 18 21 20",
  "/staff/audit": "M12 7 V12 L15.5 14 M12 3.5 a8.5 8.5 0 1 0 .01 0Z",
  "/staff/site": "M12 3.5 a8.5 8.5 0 1 0 .01 0Z M3.5 12 H20.5 M12 3.5 C7.5 8 7.5 16 12 20.5 C16.5 16 16.5 8 12 3.5",
};

/** Down the side on a computer; a bar you can slide, under the thumb, on a phone. */
export function StaffNav({ links, waiting }: { links: [string, string][]; waiting: number }) {
  const path = usePathname();
  const bar = useRef<HTMLElement>(null);
  const here =
    links.map(([href]) => href).filter((href) => path === href || (href !== "/staff" && path.startsWith(`${href}/`)))
      .sort((a, b) => b.length - a.length)[0];
  useEffect(() => {
    const [strip, on] = [bar.current, bar.current?.querySelector<HTMLElement>("[aria-current]")];
    if (strip && on) strip.scrollLeft = on.offsetLeft - strip.clientWidth / 2 + on.offsetWidth / 2;
  }, [here]);
  return (
    <nav
      ref={bar}
      aria-label="Staff"
      className="fixed inset-x-2 bottom-2 z-40 flex gap-1 overflow-x-auto rounded-[1.75rem] bg-ink p-1.5 shadow-xl shadow-ink/30 [scrollbar-width:none] lg:static lg:flex-col lg:overflow-visible lg:rounded-none lg:bg-transparent lg:p-0 lg:shadow-none"
    >
      {links.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={href === here ? "page" : undefined}
          className="relative flex min-w-[4.7rem] flex-1 flex-col items-center gap-0.5 whitespace-nowrap rounded-[1.4rem] px-2 py-1.5 text-xs font-bold transition-colors hover:bg-white/15 aria-[current]:bg-maize aria-[current]:text-ink lg:flex-none lg:flex-row lg:gap-3 lg:rounded-full lg:px-4 lg:py-3 lg:text-base"
        >
          <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={ICONS[href]} />
          </svg>
          {label}
          {href === "/staff" && waiting > 0 && (
            <span key={waiting} className="pop absolute right-2 top-0.5 min-w-6 rounded-full bg-tomato px-1.5 py-0.5 text-center text-xs font-bold text-ink lg:static lg:ml-auto lg:text-sm">
              {waiting}
              <span className="sr-only"> waiting on you</span>
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}

export function Tabs({ pages, label }: { pages: [string, string][]; label: string }) {
  const path = usePathname();
  return (
    <nav className="mb-8 flex flex-wrap gap-2 print:hidden" aria-label={label}>
      {pages.map(([href, name]) => (
        <Link key={href} href={href} aria-current={path === href || (pages.every(([p]) => p !== path) && href.split("/").length > 3 && path.startsWith(`${href}/`)) ? "page" : undefined} className="chip">
          {name}
        </Link>
      ))}
    </nav>
  );
}
