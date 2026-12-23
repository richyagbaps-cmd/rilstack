"use client";

import { useActionState } from "react";
import { recordReceived } from "./actions.ts";

export function ReceiveForm({ id, k }: { id: string; k: string }) {
  const [result, run, pending] = useActionState(recordReceived, null);
  if (result?.done) return <p role="status" className="rounded-lg bg-mint px-4 py-3 font-medium">{result.done}</p>;
  return (
    <form action={run} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="k" value={k} />
      <label className="block text-sm font-medium">
        Your name
        <input name="name" required className="mt-1 w-full rounded-lg border border-ink/45 bg-surface px-3.5 py-2.5" />
      </label>
      {result?.error && <p role="alert" className="text-sm text-danger">{result.error}</p>}
      <button disabled={pending} className="btn bg-brand text-onbrand">{pending ? "Saving…" : "Confirm I received them"}</button>
    </form>
  );
}
