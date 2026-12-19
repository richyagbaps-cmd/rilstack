"use client";

import { useState } from "react";
import { naira } from "../../lib/rules.ts";

/** Round numbers up the side: 1, 2 or 5 of something. */
function ticks(max: number) {
  const rough = max / 4 || 1;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * ten).find((n) => n >= rough)!;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}
const short = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG", { notation: "compact", maximumFractionDigits: 1 })}`;

/** One amount for each month. The table under it has the same numbers. */
export function Columns({ title, points }: { title: string; points: { name: string; value: number; more?: string }[] }) {
  const [on, setOn] = useState<number | null>(null);
  const marks = ticks(Math.max(...points.map((p) => p.value), 1));
  const top = marks.at(-1)!;
  const best = points.reduce((b, p, i) => (p.value > points[b].value ? i : b), 0);
  const shown = on ?? best;
  // Only every few names are written when there are many.
  const every = Math.ceil(points.length / 12);
  return (
    <figure className="card">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-6">
        <span className="font-bold">{title}</span>
        <span className="text-sm tabular-nums" aria-live="polite">
          {on === null && points.length > 1 && "Best: "}
          {points[shown].name}, <strong>{naira(points[shown].value)}</strong>
          {points[shown].more && `, ${points[shown].more}`}
        </span>
      </figcaption>
      <div className="mt-5 flex gap-3" onPointerLeave={() => setOn(null)}>
        <div className="relative h-52 w-12 shrink-0 text-right text-xs tabular-nums text-ink/75" aria-hidden="true">
          {marks.map((m) => (
            <span key={m} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(m / top) * 100}%` }}>
              {short(m)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative flex h-52">
            {marks.map((m) => (
              <span key={m} aria-hidden="true" className={`absolute inset-x-0 h-px ${m ? "bg-ink/10" : "bg-ink/40"}`} style={{ bottom: `${(m / top) * 100}%` }} />
            ))}
            {points.map((p, i) => (
              <button
                key={p.name}
                type="button"
                aria-label={`${p.name}, ${naira(p.value)}`}
                className={`relative flex min-w-0 flex-1 items-end justify-center rounded-t-lg ${on === i ? "bg-[#7a2bd6]/10" : ""}`}
                onPointerEnter={() => setOn(i)}
                onFocus={() => setOn(i)}
                onBlur={() => setOn(null)}
              >
                <span className="w-[70%] max-w-6 rounded-t bg-[#7a2bd6]" style={{ height: `${(Math.max(p.value, 0) / top) * 100}%` }} />
              </button>
            ))}
          </div>
          <div className="mt-2 flex text-xs text-ink/75" aria-hidden="true">
            {points.map((p, i) => (
              <span key={p.name} className="min-w-0 flex-1 text-center">
                {i % every === 0 && <span className="block">{p.name.split(" ")[0]}{(i === 0 || p.name.startsWith("Jan")) && <span className="block">{p.name.split(" ")[1]}</span>}</span>}
              </span>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}
