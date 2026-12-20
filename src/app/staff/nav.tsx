"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon } from "./drawings.tsx";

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
      className="fixed inset-x-0 bottom-0 z-40 flex gap-1 overflow-x-auto border-t border-white/10 bg-ink px-2 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 [scrollbar-width:none] lg:static lg:flex-col lg:gap-0.5 lg:overflow-visible lg:border-0 lg:p-0"
    >
      {links.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={href === here ? "page" : undefined}
          className="group relative flex min-w-[4.7rem] flex-1 flex-col items-center gap-0.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white aria-[current]:bg-white/[0.14] aria-[current]:font-semibold aria-[current]:text-white lg:flex-none lg:flex-row lg:gap-3 lg:px-3 lg:py-2.5 lg:text-[0.9375rem]"
        >
          <Icon name={href} className="h-5 w-5 group-aria-[current]:text-[#ffc21a]" />
          {label}
          {href === "/staff" && waiting > 0 && (
            <span key={waiting} className="absolute right-3 top-0.5 min-w-5 rounded-md bg-[#ffc21a] px-1.5 py-px text-center text-xs font-bold text-ink lg:static lg:ml-auto">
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
  const bar = useRef<HTMLElement>(null);
  // On a phone the row is wider than the screen: bring the open page into view.
  useEffect(() => {
    const open = bar.current?.querySelector<HTMLElement>("[aria-current]");
    if (open) bar.current!.scrollLeft = open.offsetLeft - bar.current!.offsetLeft - 16;
  }, [path]);
  return (
    <nav ref={bar} className="mb-8 flex gap-5 overflow-x-auto border-b border-line [scrollbar-width:thin] lg:flex-wrap lg:gap-y-0 print:hidden" aria-label={label}>
      {pages.map(([href, name]) => (
        <Link key={href} href={href} aria-current={path === href || (pages.every(([p]) => p !== path) && href.split("/").length > 3 && path.startsWith(`${href}/`)) ? "page" : undefined} className="tab">
          {name}
        </Link>
      ))}
    </nav>
  );
}
