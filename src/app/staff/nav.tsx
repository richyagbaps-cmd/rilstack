"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./drawings.tsx";

/** Down the side on a computer. On a phone, the first four under the thumb and the rest behind More. */
const ON_BAR = 4;
export function StaffNav({ links, waiting }: { links: [string, string][]; waiting: number }) {
  const path = usePathname();
  const [more, setMore] = useState(false);
  const here =
    links.map(([href]) => href).filter((href) => path === href || (href !== "/staff" && path.startsWith(`${href}/`)))
      .sort((a, b) => b.length - a.length)[0];
  useEffect(() => setMore(false), [path]);
  const crowded = links.length > ON_BAR + 1;
  const hiddenHere = crowded && links.findIndex(([href]) => href === here) >= ON_BAR;
  const item =
    "side-link group relative flex flex-1 flex-col items-center gap-0.5 whitespace-nowrap rounded-lg px-1 py-1.5 text-xs font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white aria-[current]:bg-white/[0.14] aria-[current]:font-semibold aria-[current]:text-white lg:flex-none lg:flex-row lg:gap-3 lg:px-3 lg:py-2.5 lg:text-[0.9375rem]";
  return (
    <>
      {more && (
        <div className="fixed inset-0 z-30 bg-ink/40 lg:hidden" onClick={() => setMore(false)}>
          <div
            className="absolute inset-x-2 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] grid grid-cols-2 gap-1 rounded-[18px] border border-white/10 bg-surface p-2"
            onClick={(e) => e.stopPropagation()}
          >
            {links.slice(ON_BAR).map(([href, label]) => (
              <Link
                key={href}
                href={href}
                aria-current={href === here ? "page" : undefined}
                className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium text-white/85 hover:bg-white/10 aria-[current]:bg-white/[0.14] aria-[current]:text-white"
              >
                <Icon name={href} className="h-5 w-5" />
                {label}
              </Link>
            ))}
          </div>
        </div>
      )}
      <nav
        aria-label="Staff"
        className="fixed inset-x-0 bottom-0 z-40 flex gap-1 border-t border-white/10 bg-black/90 backdrop-blur px-2 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 lg:static lg:flex-col lg:gap-0.5 lg:border-0 lg:p-0"
      >
        {links.map(([href, label], i) => (
          <Link
            key={href}
            href={href}
            aria-current={href === here ? "page" : undefined}
            className={`${item} ${crowded && i >= ON_BAR ? "hidden lg:flex" : "flex"}`}
          >
            <Icon name={href} className="h-5 w-5 group-aria-[current]:text-accent" />
            {label}
            {href === "/staff" && waiting > 0 && (
              <span key={waiting} className="absolute right-3 top-0.5 min-w-5 rounded-full bg-accent px-1.5 py-px text-center text-xs font-bold text-white lg:static lg:ml-auto">
                {waiting}
                <span className="sr-only"> waiting on you</span>
              </span>
            )}
          </Link>
        ))}
        {crowded && (
          <button
            type="button"
            onClick={() => setMore((open) => !open)}
            aria-expanded={more}
            aria-current={hiddenHere ? "page" : undefined}
            className={`${item} flex lg:hidden`}
          >
            <svg viewBox="0 0 24 24" className={`h-5 w-5 ${hiddenHere ? "text-accent" : ""}`} fill="currentColor" aria-hidden>
              <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
            </svg>
            More
          </button>
        )}
      </nav>
    </>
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
    <nav ref={bar} className="mb-8 flex gap-5 overflow-x-auto border-b border-line [scrollbar-width:thin] print:hidden" aria-label={label}>
      {pages.map(([href, name]) => (
        <Link key={href} href={href} aria-current={path === href || (pages.every(([p]) => p !== path) && href.split("/").length > 3 && path.startsWith(`${href}/`)) ? "page" : undefined} className="tab">
          {name}
        </Link>
      ))}
    </nav>
  );
}
