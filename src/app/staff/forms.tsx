"use client";

import { useActionState, useEffect, useId, useState, startTransition, type ReactNode } from "react";
import type { Choice } from "../../lib/catalog.ts";
import { discountOf, lineTotal, naira, parseNaira, parseQuantity } from "../../lib/rules.ts";
import { deliveryFee, loadOf } from "../../lib/delivery.ts";
import type { Result } from "./actions.ts";

export const field =
  "mt-1 w-full rounded-lg border border-ink/45 bg-surface px-3.5 py-2.5 text-base focus:border-accent";

const BUTTONS = {
  primary: "bg-brand text-onbrand",
  plain: "border border-line bg-surface text-ink hover:border-accent/60 hover:bg-pale",
  danger: "bg-danger text-white",
};

/** A form that keeps what was typed when the server refuses it, and says why. */
export function ActionForm({
  action,
  hidden = {},
  submit,
  tone = "primary",
  wide,
  children,
}: {
  action: (previous: Result, form: FormData) => Promise<Result>;
  hidden?: Record<string, string>;
  submit: string;
  tone?: keyof typeof BUTTONS;
  wide?: boolean;
  children?: ReactNode;
}) {
  const [result, run, pending] = useActionState(async (previous: Result, data: FormData) => {
    const answer = await action(previous, data);
    return answer;
  }, null);
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => run(data));
      }}
    >
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      {result?.error && (
        <p role="alert" className="rounded-lg bg-peach px-4 py-3 text-sm font-medium">
          {result.error}
        </p>
      )}
      {result?.done && (
        <p role="status" className="rounded-lg bg-mint px-4 py-3 text-sm font-medium">
          {result.done}
        </p>
      )}
      <button
        disabled={pending}
        className={`btn disabled:opacity-60 ${wide ? "w-full text-lg" : ""} ${BUTTONS[tone]}`}
      >
        {pending ? "Saving…" : submit}
      </button>
    </form>
  );
}

type Line = { key: number; product: string; quantity: string; unit: string; price: string };

export function ItemsEditor({
  initial,
  priced = false,
  choices = [],
  discount: firstDiscount = "",
  delivery,
  orderId,
}: {
  /** The order being edited, whose own goods are left out of what is free to sell. */
  orderId?: string;
  discount?: string;
  /** Where the goods go. With it, the list shows the delivery fee and asks about night, weekend and extra stops. */
  delivery?: { pickup: boolean; state: string; salesRep?: boolean };
  choices?: Choice[];
  initial: { product: string; quantity: string; unit: string; price?: string }[];
  priced?: boolean;
}) {
  // The price list fills in prices, and they can still be changed.
  const listPrice = (product: string, unit: string) => {
    const known = priced && choices.find((c) => c.name === product);
    return (known && (unit === known.unit ? known.price : unit === "kg" ? known.kiloPrice : "")) || "";
  };
  const [lines, setLines] = useState<Line[]>(() =>
    (initial.length ? initial : [{ product: "", quantity: "", unit: "" }]).map((item, key) => ({
      ...item,
      price: item.price || listPrice(item.product, item.unit),
      key,
    })),
  );
  const listId = useId();
  // What is free to sell, kept up to date while the form is open, so two people typing orders see the same stock.
  const [free, setFree] = useState<Record<string, number>>(() =>
    Object.fromEntries(choices.filter((c) => c.free != null).map((c) => [c.name.toLowerCase(), c.free!])),
  );
  useEffect(() => {
    if (!choices.length) return;
    let live = true;
    const load = () =>
      fetch(`/staff/stock-now${orderId ? `?except=${orderId}` : ""}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((next) => live && next && setFree(next))
        .catch(() => {});
    const timer = setInterval(load, 15_000);
    const back = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", back);
    return () => { live = false; clearInterval(timer); document.removeEventListener("visibilitychange", back); };
  }, [orderId, choices.length]);
  /** Free to sell after everything already on this form, in the product's own unit, or null when it is not counted. */
  const leftOf = (product: string) => {
    const key = product.trim().toLowerCase();
    const known = choices.find((c) => c.name.toLowerCase() === key);
    if (!known || !(key in free)) return null;
    const taken = lines.reduce((sum, l) => {
      if (l.product.trim().toLowerCase() !== key) return sum;
      const q = (parseQuantity(l.quantity) ?? 0) / 1000;
      return sum + (l.unit === "kg" && known.unit !== "kg" ? (known.kg ? q / known.kg : 0) : q);
    }, 0);
    return { left: Math.round((free[key] - taken) * 1000) / 1000, unit: known.unit, start: free[key] };
  };
  const [discount, setDiscount] = useState(firstDiscount);
  const [nightWeekend, setNightWeekend] = useState(false);
  const [stops, setStops] = useState("");
  const change = (key: number, name: keyof Line, value: string) => {
    // Picking a known product fills in its unit.
    const known = name === "product" && choices.find((c) => c.name === value);
    setLines((all) =>
      all.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, [name]: value, ...(known && { unit: known.unit }) };
        const price = (name === "product" || name === "unit") && listPrice(next.product, next.unit);
        return price ? { ...next, price } : next;
      }),
    );
  };
  const totals = lines.map((l) => {
    const quantity = parseQuantity(l.quantity);
    const price = parseNaira(l.price);
    return quantity && price ? lineTotal(quantity, price) : 0;
  });

  return (
    <fieldset>
      <legend className="font-medium">Items</legend>
      <datalist id={listId}>
        {choices.map((c) => (
          <option key={c.name} value={c.name}>
            {c.stock}
          </option>
        ))}
      </datalist>
      <input
        type="hidden"
        name="items"
        value={JSON.stringify(
          lines.map(({ product, quantity, unit, price }) => ({ product, quantity, unit, price })),
        )}
      />
      <ul className="mt-2 space-y-4">
        {lines.map((line, i) => (
          <li key={line.key} className="flex flex-wrap items-start gap-3 border-b border-ink/10 pb-4">
            <label className="flex-[3] basis-48 text-sm">
              Product
              <input
                className={field}
                list={listId}
                value={line.product}
                onChange={(e) => change(line.key, "product", e.target.value)}
              />
              {(() => {
                const s = leftOf(line.product);
                if (s) {
                  const unit = (n: number) => `${s.unit}${Math.abs(n) === 1 ? "" : "s"}`;
                  return (
                    <span aria-live="polite" className={`mt-1 block font-medium tabular-nums ${s.left < 0 ? "text-danger" : s.left === 0 ? "text-maize" : "text-leaf"}`}>
                      {s.left < 0
                        ? `${(-s.left).toLocaleString()} ${unit(s.left)} more than is free to sell (${s.start.toLocaleString()})`
                        : `${s.left.toLocaleString()} ${unit(s.left)} left to sell`}
                    </span>
                  );
                }
                const known = choices.find((c) => c.name === line.product);
                return known && known.stock !== "In stock" ? <span className="mt-1 block font-medium text-ink">{known.stock}</span> : null;
              })()}
            </label>
            <label className="min-w-20 flex-1 basis-20 text-sm">
              Quantity
              <input
                className={field}
                inputMode="decimal"
                value={line.quantity}
                onChange={(e) => change(line.key, "quantity", e.target.value)}
              />
            </label>
            <label className="min-w-28 flex-1 basis-28 text-sm">
              Unit
              <input
                className={field}
                placeholder="bags"
                value={line.unit}
                onChange={(e) => change(line.key, "unit", e.target.value)}
              />
            </label>
            {priced && (
              <label className="min-w-36 flex-1 basis-36 text-sm">
                Price (₦)
                <input
                  className={field}
                  inputMode="decimal"
                  value={line.price}
                  onChange={(e) => change(line.key, "price", e.target.value)}
                />
              </label>
            )}
            {priced && (
              <p className="min-w-28 self-end pb-3 text-right text-sm tabular-nums">{naira(totals[i])}</p>
            )}
            {lines.length > 1 && (
              <button
                type="button"
                className="self-end pb-3 text-sm underline"
                aria-label={`Remove ${line.product || `item ${i + 1}`}`}
                onClick={() => setLines((all) => all.filter((l) => l.key !== line.key))}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          className="text-sm font-medium underline"
          onClick={() =>
            setLines((all) => [
              ...all,
              { key: Math.max(...all.map((l) => l.key)) + 1, product: "", quantity: "", unit: "", price: "" },
            ])
          }
        >
          Add another item
        </button>
        {priced && (() => {
          const subtotal = totals.reduce((a, b) => a + b, 0);
          const off = discountOf(discount, subtotal);
          const amount = off && !("error" in off) ? off.amount : 0;
          const units = new Map(choices.map((c) => [c.name.trim().toLowerCase(), { unit: c.unit, kg: c.kg ?? null }]));
          const fee = delivery ? deliveryFee(delivery, loadOf(lines, units), { nightWeekend, stops: Number(stops) || 0, salesRep: delivery.salesRep }) : null;
          const carriage = fee && !("error" in fee) ? fee.amount : 0;
          return (
            <p className="text-right font-semibold tabular-nums">
              {amount > 0 && <span className="block text-sm font-normal text-ink/75">Before discount {naira(subtotal)}, less {naira(amount)}</span>}
              {fee && !("error" in fee) && <span className="block text-sm font-normal text-ink/75">{fee.label}: {naira(fee.amount)}</span>}
              Total {naira(subtotal - amount + carriage)}
            </p>
          );
        })()}
      </div>
      {priced && (
        <label className="mt-4 block max-w-xs text-sm font-medium">
          Discount (optional)
          <input name="discount" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="10000 or 5%" className={field} />
          <span className="mt-1 block font-normal text-ink/75">The director sees it when approving the list.</span>
        </label>
      )}
      {priced && delivery && !delivery.pickup && (
        <div className="mt-4 flex flex-wrap items-end gap-6 text-sm">
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" name="night_weekend" value="1" checked={nightWeekend} onChange={(e) => setNightWeekend(e.target.checked)} />
            Night or weekend delivery (+25%)
          </label>
          <label className="block max-w-[10rem] font-medium">
            Extra stops (₦4,000 each)
            <input name="extra_stops" inputMode="numeric" value={stops} onChange={(e) => setStops(e.target.value.replace(/\D/g, ""))} placeholder="0" className={field} />
          </label>
          <p className="basis-full text-ink/75">
            Delivery to {delivery.state} is added from the cartons and bags on this list. Under 30 cartons or 20 bags, the rate doubles.
          </p>
        </div>
      )}
    </fieldset>
  );
}

/** The lines of a manual journal entry, with running totals. */
export function JournalLines({ accounts }: { accounts: { code: string; name: string }[] }) {
  const blank = { account: "", debit: "", credit: "" };
  const [lines, setLines] = useState([blank, blank]);
  const sum = (side: "debit" | "credit") => lines.reduce((t, l) => t + (parseNaira(l[side]) ?? 0), 0);
  const set = (i: number, change: Partial<typeof blank>) =>
    setLines((all) => all.map((l, j) => (i === j ? { ...l, ...change } : l)));
  const gap = sum("debit") - sum("credit");
  return (
    <fieldset className="space-y-3">
      <legend className="font-medium">Lines</legend>
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />
      {lines.map((line, i) => (
        <div key={i} className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
          <label className="text-sm">
            Account
            <select className={field} value={line.account} onChange={(e) => set(i, { account: e.target.value })}>
              <option value="">Choose</option>
              {accounts.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.code} {a.name}
                </option>
              ))}
            </select>
          </label>
          {(["debit", "credit"] as const).map((side) => (
            <label key={side} className="text-sm capitalize">
              {side}
              <input
                className={field}
                inputMode="decimal"
                value={line[side]}
                onChange={(e) => set(i, { [side]: e.target.value })}
              />
            </label>
          ))}
        </div>
      ))}
      <div className="flex flex-wrap justify-between gap-3 text-sm">
        <button type="button" className="underline" onClick={() => setLines((all) => [...all, blank])}>
          Add a line
        </button>
        <p className="tabular-nums">
          Debits {naira(sum("debit"))}, credits {naira(sum("credit"))}
          {gap !== 0 && <span className="ml-2 font-semibold text-danger">out by {naira(Math.abs(gap))}</span>}
        </p>
      </div>
    </fieldset>
  );
}

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={`btn print:hidden ${BUTTONS.plain}`}
    >
      Print
    </button>
  );
}
