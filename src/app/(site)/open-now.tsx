"use client";

import { useEffect, useState } from "react";

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** Reads hours written like "Mon-Sat 8:00-18:00" or "Monday to Saturday, 8am - 6pm". Null if it can't. */
export function parseHours(text: string): { from: number; to: number; open: number; close: number } | null {
  const lower = text.toLowerCase();
  const days = [...lower.matchAll(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*/g)].map((m) => DAYS.indexOf(m[1]));
  const times = [...lower.matchAll(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\b/g)]
    .map((m) => {
      let h = Number(m[1]);
      if (m[3] === "pm" && h < 12) h += 12;
      if (m[3] === "am" && h === 12) h = 0;
      return h * 60 + Number(m[2] ?? 0);
    })
    .filter((t) => t <= 24 * 60);
  if (days.length < 1 || times.length < 2) return null;
  return { from: days[0], to: days[1] ?? days[0], open: times[0], close: times[1] };
}

/** "Open now" or "Closed now", worked out in Lagos time on the visitor's device. */
export function OpenNow({ hours }: { hours: string }) {
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    const rule = parseHours(hours);
    if (!rule) return;
    const check = () => {
      const lagos = new Date(Date.now() + 60 * 60 * 1000); // UTC+1, no daylight saving
      const day = lagos.getUTCDay();
      const minute = lagos.getUTCHours() * 60 + lagos.getUTCMinutes();
      const onDay = rule.from <= rule.to ? day >= rule.from && day <= rule.to : day >= rule.from || day <= rule.to;
      setOpen(onDay && minute >= rule.open && minute < rule.close);
    };
    check();
    const timer = setInterval(check, 60_000);
    return () => clearInterval(timer);
  }, [hours]);
  if (open === null) return null;
  return (
    <span className={`badge ${open ? "badge-in" : "bg-pale text-[color:var(--text-secondary)]"}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${open ? "bg-[#30d158]" : "bg-[#6e6e73]"}`} />
      {open ? "Open now" : "Closed now"}
    </span>
  );
}
