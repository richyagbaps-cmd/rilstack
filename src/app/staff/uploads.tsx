"use client";

import { useActionState, useState } from "react";
import type { Result } from "./actions.ts";
import { field } from "./forms.tsx";

/** Attaches a screenshot of a transfer to its payment. */
export function ProofUpload({ action, paymentId }: { action: (r: Result, f: FormData) => Promise<Result>; paymentId: string }) {
  const [result, run, pending] = useActionState(action, null);
  return (
    <form action={run} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="payment_id" value={paymentId} />
      <input type="file" name="proof" accept="image/jpeg,image/png,image/webp" required className="max-w-56 text-sm" />
      <button disabled={pending} className="btn bg-brand !px-3 !py-1.5 text-sm text-onbrand">{pending ? "Saving…" : "Attach"}</button>
      {result?.error && <span className="w-full text-danger">{result.error}</span>}
      {result?.done && <span className="w-full text-leaf">{result.done}</span>}
    </form>
  );
}

/** A product's picture: choose a file, or take it away. */
export function PictureUpload({ action, productId, has }: { action: (r: Result, f: FormData) => Promise<Result>; productId: string; has: boolean }) {
  const [result, run, pending] = useActionState(action, null);
  return (
    <div className="space-y-2">
      <form action={run} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="product_id" value={productId} />
        <input type="file" name="image" accept="image/jpeg,image/png,image/webp" required className="max-w-60 text-sm" />
        <button disabled={pending} className="btn bg-brand !px-3 !py-1.5 text-sm text-onbrand">{pending ? "Saving…" : has ? "Replace picture" : "Add picture"}</button>
      </form>
      {has && (
        <form action={run}>
          <input type="hidden" name="product_id" value={productId} />
          <input type="hidden" name="remove" value="1" />
          <button className="text-sm text-ink/70 underline">Remove the picture</button>
        </form>
      )}
      {result?.error && <p className="text-sm text-danger">{result.error}</p>}
      {result?.done && <p className="text-sm text-leaf">{result.done}</p>}
    </div>
  );
}

/** How many of each sold item came back. */
export function ReturnInputs({ items }: { items: { product: string; quantity: string; unit: string }[] }) {
  const [back, setBack] = useState<Record<string, string>>({});
  return (
    <fieldset>
      <legend className="text-sm font-medium">How many came back</legend>
      <input type="hidden" name="items" value={JSON.stringify(Object.entries(back).map(([product, quantity]) => ({ product, quantity })))} />
      <ul className="mt-2 space-y-2">
        {items.map((i) => (
          <li key={i.product} className="flex items-center justify-between gap-3 text-sm">
            <span>{i.product} <span className="text-ink/60">(sold {i.quantity} {i.unit})</span></span>
            <input inputMode="decimal" className={`${field} !mt-0 !w-28`} placeholder="0" value={back[i.product] ?? ""}
              onChange={(e) => setBack({ ...back, [i.product]: e.target.value })} />
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
