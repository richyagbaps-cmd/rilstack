"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { kiloPrice, lineTotal, naira, parseQuantity } from "../../lib/rules.ts";
import { placeWebOrder, type Placed } from "./order-action.ts";
import { COMPANY } from "../company.ts";
import { WhatsAppIcon } from "./whatsapp-icon.tsx";

type Product = {
  name: string; description: string; unit: string; price: number; kg: number | null; out: boolean; low: boolean;
};
type Choice = { quantity: string; kilos: boolean };

const box = "mt-1 w-full rounded-lg border border-ink/45 bg-surface px-3.5 py-2.5 text-base font-normal text-ink";
const money = (kobo: number) => naira(kobo).replace(/\.00$/, "");

export function OrderBuilder({ products, phone }: { products: Product[]; phone: string }) {
  const [basket, setBasket] = useState<Record<string, Choice>>({});
  const [delivery, setDelivery] = useState(true);
  const [placed, send, sending] = useActionState(async (before: Placed, form: FormData) => {
    const answer = await placeWebOrder(before, form);
    if (answer?.number) {
      setBasket({});
    }
    return answer;
  }, null);

  // The form is much taller than the answer that replaces it, so bring the answer into view.
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (placed?.number) card.current?.scrollIntoView({ block: "center" });
  }, [placed]);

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
  const total = lines.reduce((sum, l) => sum + l.total, 0);
  const ready = lines.length > 0 && !unreadable && lines.every((l) => l.whole);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => send(form));
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1.5fr_1fr]">
      <div className="min-w-0">
      <ul className="space-y-3">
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
            <li key={p.name} className={`rounded-xl border bg-surface p-4 transition-colors sm:p-5 ${on ? "border-accent ring-1 ring-accent" : "border-line"}`}>
              <div className="flex items-center gap-4">
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-bold leading-snug">{p.name}</h3>
                  {p.description && <p className="soft text-sm">{p.description}</p>}
                  {(p.out || p.low) && (
                    <p className="badge mt-1.5 bg-peach">{p.out ? "Out of stock" : "Low stock"}</p>
                  )}
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
                <dl className="flex gap-6">
                  <div>
                    <dt className="soft text-sm">Per {p.unit}</dt>
                    <dd className="text-xl font-bold tabular-nums">{money(p.price)}</dd>
                  </div>
                  {p.kg && p.unit !== "kg" && (
                    <div>
                      <dt className="soft text-sm">Per kg</dt>
                      <dd className="text-xl font-bold tabular-nums">{money(kiloPrice(p.price, p.kg))}</dd>
                    </div>
                  )}
                </dl>
                {!p.out && (
                  <div className="flex flex-wrap items-center gap-3">
                    {p.kg && p.unit !== "kg" && (
                      <div role="group" aria-label={`How to buy ${p.name}`} className="flex rounded-lg border border-line p-0.5 text-sm font-semibold">
                        {[false, true].map((kilos) => (
                          <button
                            key={String(kilos)}
                            type="button"
                            aria-pressed={c.kilos === kilos}
                            onClick={() => set(p, { kilos })}
                            className="rounded-md px-3 py-1.5 capitalize aria-pressed:bg-brand aria-pressed:text-white"
                          >
                            {kilos ? "Kilos" : `${p.unit}s`}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => step(-1)} disabled={!now} aria-label={`Less ${p.name}`} className="btn h-11 w-11 border border-line !p-0 text-xl disabled:opacity-40">
                        &minus;
                      </button>
                      <input
                        className="h-11 w-16 rounded-lg border border-ink/45 bg-surface text-center text-lg font-bold tabular-nums"
                        inputMode="decimal"
                        aria-label={`${p.name}, number of ${unit === "kg" ? "kilos" : `${unit}s`}`}
                        placeholder="0"
                        maxLength={7}
                        value={c.quantity}
                        onChange={(e) => set(p, { quantity: e.target.value })}
                      />
                      <button type="button" onClick={() => step(1)} aria-label={`More ${p.name}`} className="btn h-11 w-11 bg-brand !p-0 text-xl text-white">
                        +
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {lines.length > 0 && (
        <a href="#your-order" className="btn sticky bottom-20 z-10 mt-3 !flex justify-between bg-brand text-white shadow-lg lg:hidden">
          <span>Your order</span>
          <span className="tabular-nums">{money(total)}</span>
        </a>
      )}
      </div>

      <div id="your-order" ref={card} className="card scroll-mt-20 !p-6 lg:sticky lg:top-20">
        {placed?.number && !lines.length ? (
          <div role="status" className="text-center">
            <span aria-hidden className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-leaf/15 text-leaf ring-1 ring-leaf/40">
              <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
            </span>
            <h3 className="mt-4 text-2xl font-bold">We have your order</h3>
            <p className="soft mt-4 text-sm font-semibold uppercase tracking-wide">Your order number</p>
            <p className="mt-1 text-3xl font-bold tabular-nums text-gradient">{placed.number}</p>
            <p className="mt-3 text-lg">
              Total <strong className="tabular-nums">{money(placed.total!)}</strong>
            </p>
            <p className="mt-4 text-lg">We will call you to confirm it. Please do not pay anyone before that call.</p>
            <a
              href={`${COMPANY.whatsapp.split("?")[0]}?text=${encodeURIComponent(`Hello Rick Investments, I just placed order ${placed.number} on your website.`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn mt-5 !inline-flex items-center gap-2 bg-[#25D366] text-[#0b2e17] hover:brightness-105"
            >
              <WhatsAppIcon className="h-5 w-5" /> Send us your order number
            </a>
            <p className="soft mt-3 text-sm">Or call {phone}.</p>
          </div>
        ) : (
          <>
            <h3 className="text-lg font-bold">Your order</h3>
            {!lines.length && <p className="mt-2 text-lg">Nothing yet. Add something to see what it costs.</p>}
            {lines.length > 0 && (
              <ul className="mt-4 divide-y divide-ink/15">
                {lines.map(({ p, unit, quantity, total: cost, whole }) => (
                  <li key={p.name} className="py-2.5">
                    <div className="flex justify-between gap-4">
                      <span>
                        <span className="font-bold">{p.name}</span>
                        <span className="block text-sm">
                          {quantity} {unit === "kg" ? "kg" : `${unit}${quantity === "1" ? "" : "s"}`} at {money(each(p, unit === "kg"))}
                        </span>
                      </span>
                      <span className="font-bold tabular-nums">{money(cost)}</span>
                    </div>
                    {!whole && <p className="mt-1 text-sm font-bold text-danger">Order whole {unit}s, or switch to kilos.</p>}
                  </li>
                ))}
              </ul>
            )}
            {unreadable && <p className="mt-3 font-bold text-danger">Use numbers only for how many you want.</p>}
            <p className="mt-4 flex items-baseline justify-between gap-4 border-t-2 border-ink pt-3" aria-live="polite">
              <span className="font-bold">Total</span>
              <span key={total} className="block text-2xl font-bold tabular-nums">{money(total)}</span>
            </p>
            <p className="mt-2 text-sm">Delivery, if you need it, is agreed when we call.</p>
            {lines.length > 0 && (
              <form onSubmit={submit} className="mt-6 space-y-4">
                <input type="hidden" name="items" value={JSON.stringify(lines.map((l) => ({ product: l.p.name, quantity: l.quantity, unit: l.unit })))} />
                <input type="hidden" name="total" value={total} />
                <input type="hidden" name="fulfilment" value={delivery ? "delivery" : "pickup"} />
                <input name="company_fax" className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" />
                <label className="block font-bold">
                  Your name
                  <input className={box} name="customer_name" autoComplete="name" maxLength={100} required />
                </label>
                <label className="block font-bold">
                  Phone number we can call
                  <input className={box} name="customer_phone" type="tel" autoComplete="tel" maxLength={30} required />
                </label>
                <div role="group" aria-label="Delivery or pickup" className="grid grid-cols-2 rounded-lg border border-line p-0.5 font-semibold">
                  {[true, false].map((d) => (
                    <button key={String(d)} type="button" aria-pressed={delivery === d} onClick={() => setDelivery(d)} className="rounded-md py-2.5 aria-pressed:bg-brand aria-pressed:text-white">
                      {d ? "Deliver it" : "I will collect"}
                    </button>
                  ))}
                </div>
                {delivery && (
                  <label className="block font-bold">
                    Delivery address
                    <textarea className={box} name="address" rows={2} autoComplete="street-address" maxLength={300} required />
                  </label>
                )}
                <label className="block font-bold">
                  Anything else? (optional)
                  <textarea className={box} name="notes" rows={2} maxLength={500} />
                </label>
                {placed?.error && (
                  <p role="alert" className="rounded-lg bg-peach px-4 py-3 font-semibold">
                    {placed.error}
                  </p>
                )}
                <button disabled={sending || !ready} className="btn w-full bg-brand text-lg text-white disabled:opacity-60">
                  {sending ? "Sending…" : "Place order"}
                </button>
                <p className="text-sm">
                  We use your details only for this order. See our{" "}
                  <a href="/privacy" className="link">
                    privacy policy
                  </a>
                  .
                </p>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
