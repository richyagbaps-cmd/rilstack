import Link from "next/link";
import { db } from "../../../../../lib/db.ts";
import { canSeeFinance, chart } from "../../../../../lib/finance.ts";
import { financeSettings } from "../../../../../lib/ledger.ts";
import { has, naira, today } from "../../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../../lib/session.ts";
import { bookAction } from "../../../actions.ts";
import { ActionForm, field } from "../../../forms.tsx";
import { Area, Text } from "../../../order-forms.tsx";

const TYPES = { asset: "What we own", liability: "What we owe", equity: "Owner's money", revenue: "Income", expense: "Expenses" };

export default async function Accounts() {
  const user = await requireUser();
  if (!canSeeFinance(user)) return null;
  await noteRead(user, "Opened the accounts");
  const { query } = await db();
  const accounts = await chart(query);
  const settings = await financeSettings(query);
  const closed = (await query("select period from ops.closed_periods order by period desc")).map((r) => r.period as string);
  const used = (await query(
    "select distinct to_char(date, 'YYYY-MM') as period from ops.journal_entries order by 1 desc limit 24",
  )).map((r) => r.period as string);
  const months = used.filter((m) => m < today().slice(0, 7) && !closed.includes(m));
  const posts = has(user, "accountant");
  return (
    <div className="space-y-10">
      <section>
        <h1 className="font-slab text-2xl font-bold">Accounts</h1>
        {Object.entries(TYPES).map(([type, label]) => (
          <div key={type} className="mt-5 max-w-xl text-sm">
            <h2 className="font-semibold">{label}</h2>
            <ul className="mt-1">
              {accounts
                .filter((a) => a.type === type)
                .map((a) => (
                  <li key={a.code} className="flex justify-between gap-4 border-b border-slate-200 py-1.5">
                    <Link className="hover:underline" href={`/staff/finance/journal?account=${a.code}`}>
                      {a.code} {a.name}
                    </Link>
                    <span className="tabular-nums">{naira(a.balance)}</span>
                  </li>
                ))}
            </ul>
          </div>
        ))}
        {posts && (
          <details className="mt-5 rounded-lg border border-slate-300 p-5">
            <summary className="cursor-pointer font-medium">Add an account</summary>
            <div className="mt-4">
              <ActionForm key={accounts.length} action={bookAction} hidden={{ action: "add_account" }} submit="Add account">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Text label="Code" name="code" hint="Four digits, not used yet." />
                  <Text label="Name" name="name" />
                  <label className="block text-sm font-medium">
                    Type
                    <select className={field} name="type" defaultValue="expense">
                      {Object.entries(TYPES).map(([value, text]) => (
                        <option key={value} value={value}>
                          {text}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm font-medium">
                    Part of (optional)
                    <select className={field} name="parent" defaultValue="">
                      <option value="">None</option>
                      {accounts.map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code} {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="is_bank" /> This is a bank or cash account
                </label>
              </ActionForm>
            </div>
          </details>
        )}
      </section>
      <section>
        <h2 className="text-lg font-semibold">Closing a month</h2>
        <p className="mt-1 text-sm text-slate-600">
          Once a month is closed, nothing can be posted into it. {closed.length ? `Closed: ${closed.join(", ")}.` : "No month is closed yet."}
        </p>
        {posts && (
          <div className="mt-4 space-y-4">
            {months.length > 0 && (
              <ActionForm key={months.join()} action={bookAction} hidden={{ action: "close_period" }} submit="Close this month">
                <select className={field} name="period" aria-label="Month to close" defaultValue={months.at(-1)}>
                  {months.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </ActionForm>
            )}
            {closed.length > 0 && (
              <details>
                <summary className="cursor-pointer text-sm underline">Reopen a month</summary>
                <div className="mt-3">
                  <ActionForm key={closed.join()} action={bookAction} hidden={{ action: "reopen_period" }} submit="Reopen" tone="danger">
                    <select className={field} name="period" aria-label="Month to reopen">
                      {closed.map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                    <Area label="Reason, kept in the audit log" name="note" />
                  </ActionForm>
                </div>
              </details>
            )}
          </div>
        )}
      </section>
      <section className="max-w-xl">
        <h2 className="mb-4 text-lg font-semibold">Settings</h2>
        {posts ? (
          <ActionForm key={JSON.stringify(settings)} action={bookAction} hidden={{ action: "settings" }} submit="Save settings">
            <Text
              label="VAT included in our prices (%)"
              name="vat_percent"
              value={String(settings.vat_percent)}
              hint="0 means no VAT. The customer's total does not change. Ask your tax adviser which goods carry VAT."
            />
            <Text label="Warn when cash and bank is below (₦)" name="low_cash" value={(settings.low_cash / 100).toFixed(2)} />
            <Text label="Point out entries of at least (₦)" name="large_entry" value={(settings.large_entry / 100).toFixed(2)} hint="0 turns a warning off." />
          </ActionForm>
        ) : (
          <p className="text-sm">
            VAT {settings.vat_percent}%. Cash warning below {naira(settings.low_cash)}. Large entry from {naira(settings.large_entry)}.
          </p>
        )}
      </section>
    </div>
  );
}
