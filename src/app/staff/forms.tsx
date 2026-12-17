"use client";

import { useActionState, useId, useState, startTransition, type ReactNode } from "react";
import type { Choice } from "../../lib/catalog.ts";
import { lineTotal, naira, parseNaira, parseQuantity } from "../../lib/rules.ts";
import { burst } from "../burst.ts";
import type { Result } from "./actions.ts";

export const field =
  "mt-1 w-full rounded-2xl border-2 border-ink/40 bg-white px-4 py-2.5 text-base focus:border-ink";

const BUTTONS = {
  primary: "bg-ink text-white",
  plain: "bg-sky text-ink",
  danger: "bg-[#c42c0c] text-white",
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
    if (!answer?.error) burst(innerWidth / 2, innerHeight * 0.55);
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
        <p role="alert" className="shake rounded-2xl bg-peach px-4 py-3 text-sm font-medium">
          {result.error}
        </p>
      )}
      {result?.done && (
        <p role="status" className="pop rounded-2xl bg-mint px-4 py-3 text-sm font-medium">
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
}: {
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
              {choices.some((c) => c.name === line.product && c.stock !== "In stock") && (
                <span className="mt-1 block font-medium text-amber-900">
                  {choices.find((c) => c.name === line.product)!.stock}
                </span>
              )}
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
        {priced && (
          <p className="font-semibold tabular-nums">
            Total {naira(totals.reduce((a, b) => a + b, 0))}
          </p>
        )}
      </div>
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
          {gap !== 0 && <span className="ml-2 font-semibold text-red-800">out by {naira(Math.abs(gap))}</span>}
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
