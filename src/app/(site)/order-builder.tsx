"use client";

import { useState } from "react";
import { kiloPrice, lineTotal, naira, parseQuantity } from "../../lib/rules.ts";
import { WhatsAppIcon } from "./whatsapp-icon.tsx";
import { ALL_STATES, QUALIFYING, deliveryFee, loadOf } from "../../lib/delivery.ts";

type Product = {
  name: string; description: string; unit: string; price: number; kg: number | null; out: boolean; low: boolean;
  category: string | null; image: string | null;
};
type Choice = { quantity: string; kilos: boolean };

const money = (kobo: number) => naira(kobo).replace(/\.00$/, "");
const tel = (n: string) => `tel:${n.replace(/[^+\d]/g, "")}`;
const wa = (n: string, text: string) => {
  let d = n.replace(/\D/g, "");
  if (d.startsWith("0")) d = `234${d.slice(1)}`;
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
};

/** Availability, the one coloured thing on a card. */
function Badge({ out, low }: { out: boolean; low: boolean }) {
  const [cls, label] = out ? ["badge-out", "Out of stock"] : low ? ["badge-low", "Low stock"] : ["badge-in", "In stock"];
  return <span className={`badge ${cls}`}>{label}</span>;
}

/**
 * The price list and a quote list. Nothing here is saved or sent anywhere: the list lives on this page
 * until the visitor calls or sends it on WhatsApp, and is gone when the page reloads.
 */
export function OrderBuilder({ products, phone, chat }: { products: Product[]; phone: string; chat: string }) {
  const [basket, setBasket] = useState<Record<string, Choice>>({});
  const [where, setWhere] = useState("Lagos");

  const choice = (p: Product): Choice => basket[p.name] ?? { quantity: "", kilos: false };
  const set = (p: Product, next: Partial<Choice>) =>
    setBasket((all) => ({ ...all, [p.name]: { ...(all[p.name] ?? { quantity: "", kilos: false }), ...next } }));
  const each = (p: Product, kilos: boolean) => (kilos && p.kg ? kiloPrice(p.price, p.kg) : p.price);
  const lines = products.flatMap((p) => {
    const c = choice(p);
    const milli = p.out ? null : parseQuantity(c.quantity);
    if (!milli) return [];
    const whole = c.kilos || milli % 1000 === 0;
    return [{ p, unit: c.kilos ? "kg" : p.unit, quantity: String(milli / 1000), whole, total: lineTotal(milli, each(p, c.kilos)) }];
  });
  const unreadable = products.some((p) => choice(p).quantity.trim() && !parseQuantity(choice(p).quantity) && choice(p).quantity.trim() !== "0");
  const goods = lines.reduce((sum, l) => sum + l.total, 0);
  const units = new Map(products.map((p) => [p.name.toLowerCase(), { unit: p.unit, kg: p.kg }]));
  const fee = deliveryFee(
    { pickup: where === "pickup", state: where },
    loadOf(lines.map((l) => ({ product: l.p.name, quantity: l.quantity, unit: l.unit })), units),
  );
  const carriage = "error" in fee ? 0 : fee.amount;
  const total = goods + carriage;
  const ready = lines.length > 0 && !unreadable && lines.every((l) => l.whole);
  const plural = (unit: string, q: string) => (unit === "kg" ? "kg" : `${unit}${q === "1" ? "" : "s"}`);
  const summary = [
    "Hello Rick Investments, I would like a quote for:",
    ...lines.map((l) => `- ${l.p.name}: ${l.quantity} ${plural(l.unit, l.quantity)} = ${money(l.total)}`),
    ...("error" in fee ? [] : [`${fee.label}: ${money(fee.amount)}`]),
    `Total: ${money(total)}`,
  ].join("\n");

  return (
    <div>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {products.map((p) => {
          const c = choice(p);
          const now = parseQuantity(c.quantity) ?? 0;
          const unit = c.kilos ? "kg" : p.unit;
          const step = (by: number) => {
            const next = Math.max(0, now + by * 1000);
            set(p, { quantity: next ? String(next / 1000) : "" });
          };
          const on = now > 0 && !p.out;
          return (
            <li key={p.name} className={`flex flex-col rounded-[18px] bg-deep p-6 ${on ? "ring-2 ring-accent" : ""}`}>
              {p.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.image} alt="" loading="lazy" className="mx-auto mb-5 aspect-[4/3] w-full rounded-xl object-cover" />
              )}
              {p.category && <p className="eyebrow">{p.category}</p>}
              <h3 className="mt-1 text-[1.0625rem] font-semibold leading-snug">{p.name}</h3>
              <p className="mt-1 text-[1.0625rem] tabular-nums">
                {money(p.price)} <span className="soft text-sm">per {p.unit}</span>
              </p>
              {p.kg && p.unit !== "kg" && (
                <p className="soft text-sm tabular-nums">{money(kiloPrice(p.price, p.kg))} per kg</p>
              )}
              {p.description && <p className="soft mt-2 text-sm">{p.description}</p>}
              <div className="mt-3">
                <Badge out={p.out} low={p.low} />
              </div>
              {!p.out && (
                <div className="mt-auto flex flex-wrap items-center gap-3 pt-5">
                  {p.kg && p.unit !== "kg" && (
                    <div role="group" aria-label={`How to buy ${p.name}`} className="flex rounded-full bg-pale p-0.5 text-[0.8125rem] font-semibold">
                      {[false, true].map((kilos) => (
                        <button
                          key={String(kilos)}
                          type="button"
                          aria-pressed={c.kilos === kilos}
                          onClick={() => set(p, { kilos })}
                          className="rounded-full px-3 py-1.5 capitalize aria-pressed:bg-brand aria-pressed:text-onbrand"
                        >
                          {kilos ? "Kilos" : `${p.unit}s`}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="ml-auto flex items-center gap-1">
                    <button type="button" onClick={() => step(-1)} disabled={!now} aria-label={`Less ${p.name}`} className="grid h-10 w-10 place-items-center rounded-full bg-pale text-xl disabled:opacity-40">
                      &minus;
                    </button>
                    <input
                      className="h-10 w-14 rounded-[10px] border border-white/15 bg-canvas text-center font-semibold tabular-nums"
                      inputMode="decimal"
                      aria-label={`${p.name}, number of ${unit === "kg" ? "kilos" : `${unit}s`}`}
                      placeholder="0"
                      maxLength={7}
                      value={c.quantity}
                      onChange={(e) => set(p, { quantity: e.target.value })}
                    />
                    <button type="button" onClick={() => step(1)} aria-label={`More ${p.name}`} className="grid h-10 w-10 place-items-center rounded-full bg-pale text-xl text-accent">
                      +
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {lines.length > 0 && (
        <a href="#your-list" className="sticky bottom-4 z-10 mx-auto mt-4 flex max-w-md items-center justify-between rounded-full bg-pale/95 px-6 py-3 text-sm font-semibold backdrop-blur lg:hidden">
          <span>Your list · {lines.length} item{lines.length === 1 ? "" : "s"}</span>
          <span className="tabular-nums">{money(total)} ›</span>
        </a>
      )}

      <div id="your-list" className="mx-auto mt-10 max-w-2xl scroll-mt-20 rounded-[18px] bg-surface p-6 sm:p-8">
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="text-[1.3125rem] font-semibold">Your list</h3>
          {lines.length > 0 && (
            <button type="button" onClick={() => setBasket({})} className="btn-ghost text-sm">Clear</button>
          )}
        </div>
        {!lines.length && <p className="soft mt-2">Nothing yet. Tap + on a product to add it and see the total.</p>}
        {lines.length > 0 && (
          <ul className="mt-4 divide-y divide-white/10">
            {lines.map(({ p, unit, quantity, total: cost, whole }) => (
              <li key={p.name} className="py-3">
                <div className="flex justify-between gap-4">
                  <span>
                    <span className="font-semibold">{p.name}</span>
                    <span className="soft block text-sm">
                      {quantity} {plural(unit, quantity)} at {money(each(p, unit === "kg"))}
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums">{money(cost)}</span>
                </div>
                {!whole && <p className="mt-1 text-sm font-semibold text-danger">Order whole {unit}s, or switch to kilos.</p>}
              </li>
            ))}
          </ul>
        )}
        {unreadable && <p className="mt-3 font-semibold text-danger">Use numbers only for how many you want.</p>}
        <label className="mt-5 block text-sm font-semibold">
          Delivery
          <select
            value={where}
            onChange={(e) => setWhere(e.target.value)}
            className="mt-1.5 block w-full rounded-[10px] border border-white/15 bg-canvas px-3.5 py-2.5 text-base font-normal"
          >
            <option value="pickup">Pickup from our office (free)</option>
            {ALL_STATES.map((s) => (
              <option key={s.state} value={s.state}>
                {s.state === "Lagos" ? "Anywhere in Lagos" : `${s.state} (${s.capital})`}
              </option>
            ))}
          </select>
        </label>
        {lines.length > 0 && !("error" in fee) && (
          <div className="mt-3 flex justify-between gap-4 text-sm">
            <span className="soft">
              {fee.label}
              {fee.doubled && <span className="block text-xs">Rates are for {QUALIFYING.carton}+ cartons or {QUALIFYING.bag}+ bags; smaller loads pay double.</span>}
            </span>
            <span className="font-semibold tabular-nums">{money(fee.amount)}</span>
          </div>
        )}
        <p className="soft mt-5 text-sm">This is a quote, not an order. Call or WhatsApp to confirm and pay.</p>
        <p className="mt-2 flex items-baseline justify-between gap-4 border-t border-white/10 pt-4" aria-live="polite">
          <span className="font-semibold">Total</span>
          <span className="text-[1.75rem] font-semibold tabular-nums">{money(total)}</span>
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-4">
          <a href={tel(phone)} className="btn bg-brand px-7 py-3 text-onbrand">Call to confirm</a>
          {chat && (
            <a
              href={wa(chat, ready ? summary : "Hello Rick Investments, I would like to ask about an order.")}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ghost inline-flex items-center gap-2 text-lg"
            >
              <WhatsAppIcon className="h-5 w-5" /> WhatsApp to confirm ›
            </a>
          )}
        </div>
        <p className="soft mt-4 text-sm">
          Delivery fee is confirmed on the call. <a href="/delivery" className="link">Rates and terms ›</a> We never ask for card details on this site.
        </p>
      </div>
    </div>
  );
}
