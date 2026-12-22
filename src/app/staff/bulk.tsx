"use client";

import type { Row } from "../../lib/db.ts";
import { naira } from "../../lib/rules.ts";
import { bulkAction } from "./more-actions.ts";
import { ActionForm, field } from "./forms.tsx";

/** Tick several orders and do the same step on all of them. Each one is still checked on its own. */
export function BulkOrders({ orders, what, title, submit, password }: { orders: Row[]; what: string; title: string; submit: string; password?: boolean }) {
  if (orders.length < 2) return null;
  return (
    <details className="card">
      <summary className="row">{title} ({orders.length})</summary>
      <div className="mt-4">
        <ActionForm action={bulkAction} hidden={{ what }} submit={submit}>
          <ul className="divide-y divide-line">
            {orders.map((o) => (
              <li key={o.id}>
                <label className="flex items-center gap-3 py-2.5 text-sm">
                  <input type="checkbox" name="ids" value={o.id} defaultChecked />
                  <span className="flex-1"><b>{o.number}</b> {o.customer_name}</span>
                  {o.total != null && <span className="tabular-nums">{naira(Number(o.total))}</span>}
                </label>
              </li>
            ))}
          </ul>
          {password && (
            <label className="block max-w-sm text-sm font-medium">
              Your password
              <input type="password" name="password" autoComplete="current-password" className={field} />
            </label>
          )}
        </ActionForm>
      </div>
    </details>
  );
}
