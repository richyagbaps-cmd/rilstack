"use client";

import { useState, useTransition } from "react";
import { ActionForm } from "./forms.tsx";
import { forgetFailed, sendAction } from "./offline-actions.ts";

type Props = { waiting: number; copied: string; failed: { id: string; what: string; reason: string }[]; canSend: boolean };

/** On every page offline: how old this copy is, and what has not been sent yet. */
export function OfflineBar({ waiting, copied, failed, canSend }: Props) {
  const [busy, start] = useTransition();
  const [result, setResult] = useState<{ error?: string; done?: string } | null>(null);
  return (
    <div className="mb-8 rounded-xl bg-deep p-5 text-white print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="min-w-0 flex-1 basis-64">
          <strong>Working offline.</strong> This copy is from {copied}.{" "}
          {waiting ? `${waiting === 1 ? "1 change is" : `${waiting} changes are`} only on this computer.` : "Nothing is waiting to be sent."}
        </p>
        {canSend && (
          <button
            disabled={busy}
            onClick={() => start(async () => setResult(await sendAction()))}
            className="btn bg-surface !py-2 text-sm text-ink disabled:opacity-60"
          >
            {busy ? "Connecting…" : waiting ? "Send to the live books" : "Get the latest"}
          </button>
        )}
      </div>
      {result && (
        <p
          role={result.error ? "alert" : "status"}
          className={`mt-4 rounded-lg px-4 py-3 text-sm font-medium text-ink ${result.error ? "bg-peach" : "bg-mint"}`}
        >
          {result.error ?? result.done}
        </p>
      )}
      {failed.length > 0 && (
        <div className="mt-4 rounded-lg bg-surface p-4 text-ink">
          <p className="font-bold">These could not be sent. Do them again if they are still needed.</p>
          <ul className="mt-2 space-y-3 text-sm">
            {failed.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/10 pt-3">
                <span className="min-w-0 flex-1 basis-64 break-words">
                  {f.what}. <strong>{f.reason}</strong>
                </span>
                <ActionForm action={forgetFailed} hidden={{ id: f.id }} submit="Done with this" tone="plain" />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
