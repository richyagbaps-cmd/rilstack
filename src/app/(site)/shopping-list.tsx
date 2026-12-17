"use client";

import { useState, type MouseEvent } from "react";
import { burstFrom } from "../burst.ts";
import { Sticker, characterFor } from "../stickers.tsx";

const box = "mt-1 w-full rounded-2xl border-2 border-ink/50 px-4 py-2.5 text-base font-normal";

/** Tap what you want, say how much, and send the list by text message or email. Nothing is stored. */
export function ShoppingList({ names, phone, email }: { names: string[]; phone: string; email: string }) {
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [from, setFrom] = useState("");
  const chosen = names.filter((n) => n in picked);
  const message = [
    "Hello Rick Investments, I would like:",
    ...chosen.map((n) => `- ${n}${picked[n].trim() ? `: ${picked[n].trim()}` : ""}`),
    ...(from.trim() ? [`From ${from.trim()}`] : []),
  ].join("\n");
  const toggle = (name: string) =>
    setPicked((now) => {
      const { [name]: had, ...rest } = now;
      return had === undefined ? { ...now, [name]: "" } : rest;
    });
  const cheer = (event: MouseEvent) => burstFrom(event.currentTarget);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1.35fr_1fr]">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        {names.map((name) => {
          const on = name in picked;
          return (
            <li key={name}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle(name)}
                className={`flex h-full w-full flex-col items-center justify-between gap-3 rounded-3xl p-4 text-center text-lg font-bold leading-tight transition-colors ${on ? "bg-maize text-ink" : "bg-white/15 text-white hover:bg-white/25"}`}
              >
                <span className={`block w-3/5 ${on ? "pop" : ""}`}>
                  <Sticker name={characterFor(name)} />
                </span>
                {name}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="rounded-3xl bg-white p-6 text-ink">
        <h3 className="font-fat text-2xl">Your list</h3>
        {!chosen.length && <p className="mt-2 text-lg">Nothing yet. Tap a sticker to add it.</p>}
        {chosen.length > 0 && (
          <>
            <ul className="mt-4 space-y-4">
              {chosen.map((name) => (
                <li key={name} className="flex items-end gap-3">
                  <label className="min-w-0 flex-1 font-bold">
                    {name}
                    <input
                      className={box}
                      placeholder="What kind, and how much?"
                      maxLength={120}
                      value={picked[name]}
                      onChange={(e) => setPicked({ ...picked, [name]: e.target.value })}
                    />
                  </label>
                  <button type="button" onClick={() => toggle(name)} aria-label={`Remove ${name}`} className="btn h-12 w-12 shrink-0 bg-peach !p-0">
                    <svg viewBox="0 0 24 24" className="h-5 w-5" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" aria-hidden="true">
                      <path d="M5 5 L19 19 M19 5 L5 19" />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
            <label className="mt-5 block font-bold">
              Your name (optional)
              <input className={box} autoComplete="name" maxLength={80} value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <div className="mt-6 flex flex-wrap gap-3">
              <a className="btn bg-ink text-white" onClick={cheer} href={`sms:${phone.replace(/[^+\d]/g, "")}?&body=${encodeURIComponent(message)}`}>
                Send as a text
              </a>
              <a className="btn bg-sky" onClick={cheer} href={`mailto:${email}?subject=${encodeURIComponent("Order request")}&body=${encodeURIComponent(message)}`}>
                Send by email
              </a>
            </div>
            <p className="mt-4">This opens your own messages or email with the list already written.</p>
          </>
        )}
      </div>
    </div>
  );
}
