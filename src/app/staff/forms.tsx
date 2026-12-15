"use client";

import { useActionState, useState, startTransition, type ReactNode } from "react";
import { lineTotal, naira, parseNaira, parseQuantity } from "../../lib/rules.ts";
import type { Result } from "./actions.ts";

export const field =
  "mt-1 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-base";

const BUTTONS = {
  primary: "bg-[#1b3f5f] text-white hover:bg-[#1b2f4b]",
  plain: "border border-slate-400 bg-white text-[#1b2f4b] hover:bg-slate-100",
  danger: "bg-red-700 text-white hover:bg-red-800",
};

/** A form that keeps what was typed when the server refuses it, and says why. */
export function ActionForm({
  action,
  hidden = {},
  submit,
  tone = "primary",
  children,
}: {
  action: (previous: Result, form: FormData) => Promise<Result>;
  hidden?: Record<string, string>;
  submit: string;
  tone?: keyof typeof BUTTONS;
  children?: ReactNode;
}) {
  const [result, run, pending] = useActionState(action, null);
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
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
          {result.error}
        </p>
      )}
      {result?.done && (
        <p role="status" className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">
          {result.done}
        </p>
      )}
      <button
        disabled={pending}
        className={`rounded-md px-4 py-2 font-semibold disabled:opacity-60 ${BUTTONS[tone]}`}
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
}: {
  initial: { product: string; quantity: string; unit: string; price?: string }[];
  priced?: boolean;
}) {
  const [lines, setLines] = useState<Line[]>(() =>
    (initial.length ? initial : [{ product: "", quantity: "", unit: "" }]).map((item, key) => ({
      price: "",
      ...item,
      key,
    })),
  );
  const change = (key: number, name: keyof Line, value: string) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, [name]: value } : l)));
  const totals = lines.map((l) => {
    const quantity = parseQuantity(l.quantity);
    const price = parseNaira(l.price);
    return quantity && price ? lineTotal(quantity, price) : 0;
  });

  return (
    <fieldset>
      <legend className="font-medium">Items</legend>
      <input
        type="hidden"
        name="items"
        value={JSON.stringify(
          lines.map(({ product, quantity, unit, price }) => ({ product, quantity, unit, price })),
        )}
      />
      <ul className="mt-2 space-y-4">
        {lines.map((line, i) => (
          <li key={line.key} className="flex flex-wrap items-end gap-3 border-b border-slate-200 pb-4">
            <label className="min-w-48 flex-[3] text-sm">
              Product
              <input
                className={field}
                value={line.product}
                onChange={(e) => change(line.key, "product", e.target.value)}
              />
            </label>
            <label className="w-24 flex-1 text-sm">
              Quantity
              <input
                className={field}
                inputMode="decimal"
                value={line.quantity}
                onChange={(e) => change(line.key, "quantity", e.target.value)}
              />
            </label>
            <label className="w-24 flex-1 text-sm">
              Unit
              <input
                className={field}
                placeholder="bags"
                value={line.unit}
                onChange={(e) => change(line.key, "unit", e.target.value)}
              />
            </label>
            {priced && (
              <label className="w-32 flex-1 text-sm">
                Unit price (₦)
                <input
                  className={field}
                  inputMode="decimal"
                  value={line.price}
                  onChange={(e) => change(line.key, "price", e.target.value)}
                />
              </label>
            )}
            {priced && (
              <p className="w-32 pb-2 text-right text-sm tabular-nums">{naira(totals[i])}</p>
            )}
            {lines.length > 1 && (
              <button
                type="button"
                className="pb-2 text-sm underline"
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

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={`rounded-md px-4 py-2 font-semibold print:hidden ${BUTTONS.plain}`}
    >
      Print
    </button>
  );
}
