"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { placeWebOrder, type Placed } from "./order-action.ts";
import { kiloPrice, lineTotal, naira, parseQuantity } from "../../lib/rules.ts";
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

const box = "mt-1.5 block w-full rounded-[10px] border border-white/15 bg-canvas px-3.5 py-2.5 text-base font-normal";

/**
 * The price list and the order form. A placed order goes straight to the staff dashboard, where the team
 * confirms it by phone. WhatsApp is only for questions and complaints.
 */
export function OrderBuilder({ products, phone, chat }: { products: Product[]; phone: string; chat: string }) {
  const [basket, setBasket] = useState<Record<string, Choice>>({});
  const [where, setWhere] = useState("Lagos");
  const [sentTotal, setSentTotal] = useState(0);
  // The order as a WhatsApp message, finished with its number once it is saved.
  const [draft, setDraft] = useState<(number: string) => string>(() => () => "");
  const [placed, send, sending] = useActionState(async (before: Placed, form: FormData) => {
    const answer = await placeWebOrder(before, form);
    if (answer?.number) setBasket({});
    return answer;
  }, null);
  // The form is much taller than the answer that replaces it, so bring the answer into view.
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!placed?.number) return;
    card.current?.scrollIntoView({ block: "center" });
    // Saved for our team; now open WhatsApp with the order typed, so the customer presses Send and keeps a copy.
    if (chat) location.assign(wa(chat, draft(placed.number)));
  }, [placed]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSentTotal(total);
    const said = (key: string) => String(form.get(key) ?? "").trim();
    const items = lines.map((l) => `- ${l.p.name}: ${l.quantity} ${plural(l.unit, l.quantity)}, ${money(l.total)}`);
    const carry = "error" in fee ? "" : `${fee.label}: ${money(fee.amount)}`;
    setDraft(() => (number: string) =>
      [
        `*New order ${number}*`,
        `Name: ${said("customer_name")}`,
        `Phone: ${said("customer_phone")}`,
        where === "pickup" ? "Pickup" : `Delivery to ${where}: ${said("address")}`,
        "",
        ...items,
        ...(carry ? [carry] : []),
        `*Total: ${money(total)}*`,
        ...(said("notes") ? ["", `Notes: ${said("notes")}`] : []),
      ].join("\n"));
    startTransition(() => send(form));
  };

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
          <span>Your order · {lines.length} item{lines.length === 1 ? "" : "s"}</span>
          <span className="tabular-nums">{money(total)} ›</span>
        </a>
      )}

      <div id="your-list" ref={card} className="mx-auto mt-10 max-w-2xl scroll-mt-20 rounded-[18px] bg-surface p-6 sm:p-8">
        {placed?.number && !lines.length ? (
          <div role="status" className="text-center">
            <span aria-hidden className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-leaf/15 text-leaf">
              <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
            </span>
            <h3 className="mt-4 text-[1.75rem] font-semibold">We have your order</h3>
            <p className="soft mt-4 text-sm">Your order number</p>
            <p className="mt-1 text-[2rem] font-semibold tabular-nums">{placed.number}</p>
            <p className="mt-2 text-lg">
              Total <strong className="tabular-nums">{money(sentTotal)}</strong>
            </p>
            <p className="mx-auto mt-4 max-w-md text-[1.0625rem]">
              It has gone to our team. WhatsApp is opening with your order typed: press Send so we both have a copy. We will call you to confirm it and the delivery fee. Please do not pay anyone before that call.
            </p>
            {chat && (
              <a href={wa(chat, draft(placed.number))} className="btn mt-5 inline-flex bg-brand text-onbrand">Send my order on WhatsApp</a>
            )}
            <p className="soft mt-4 text-sm">
              A question about it? Call <a href={tel(phone)} className="link">{phone}</a>
              {chat && (
                <>
                  {" "}or{" "}
                  <a href={wa(chat, `Hello Rick Investments, I have a question about order ${placed.number}.`)} target="_blank" rel="noopener noreferrer" className="link">
                    message us on WhatsApp
                  </a>
                </>
              )}
              .
            </p>
          </div>
        ) : (
        <>
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="text-[1.3125rem] font-semibold">Your order</h3>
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
        <p className="mt-5 flex items-baseline justify-between gap-4 border-t border-white/10 pt-4" aria-live="polite">
          <span className="font-semibold">Total</span>
          <span className="text-[1.75rem] font-semibold tabular-nums">{money(total)}</span>
        </p>
        <p className="soft mt-1 text-sm">
          You pay after we call to confirm: transfer, POS or cash. <a href="/delivery" className="link">Delivery rates ›</a>
        </p>
        {lines.length > 0 && (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <input type="hidden" name="items" value={JSON.stringify(lines.map((l) => ({ product: l.p.name, quantity: l.quantity, unit: l.unit })))} />
            <input type="hidden" name="total" value={goods} />
            <input type="hidden" name="fulfilment" value={where === "pickup" ? "pickup" : "delivery"} />
            <input type="hidden" name="delivery_state" value={where === "pickup" ? "" : where} />
            <input name="company_fax" className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" />
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold">
                Your name
                <input className={box} name="customer_name" autoComplete="name" maxLength={100} required />
              </label>
              <label className="block text-sm font-semibold">
                Phone number we can call
                <input className={box} name="customer_phone" type="tel" autoComplete="tel" maxLength={30} required />
              </label>
            </div>
            {where !== "pickup" && (
              <label className="block text-sm font-semibold">
                Delivery address
                <textarea className={box} name="address" rows={2} autoComplete="street-address" maxLength={300} required />
              </label>
            )}
            <label className="block text-sm font-semibold">
              Anything else? <span className="soft font-normal">(optional)</span>
              <textarea className={box} name="notes" rows={2} maxLength={500} />
            </label>
            {placed?.error && (
              <p role="alert" className="rounded-[10px] bg-danger/15 px-4 py-3 font-semibold text-danger">
                {placed.error}
              </p>
            )}
            <button disabled={sending || !ready} className="btn w-full bg-brand py-3 text-lg text-onbrand disabled:opacity-50">
              {sending ? "Sending…" : "Place order"}
            </button>
            <p className="soft text-sm">
              Your order goes straight to our team and we call you to confirm. We never ask for card details on this site, and we use
              your details only for this order (<a href="/privacy" className="link">privacy policy</a>).
            </p>
          </form>
        )}
        </>
        )}
      </div>
    </div>
  );
}
