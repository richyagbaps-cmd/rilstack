import Link from "next/link";
import type { Row } from "../../lib/db.ts";
import { has, naira, type User } from "../../lib/rules.ts";
import { bookAction } from "./actions.ts";
import { ActionForm } from "./forms.tsx";
import { Area } from "./order-forms.tsx";

const ORDER_SOURCES = ["payment", "invoice", "advance", "goods", "refund", "cancellation"];

export function Entries({ entries, user }: { entries: Row[]; user: User }) {
  if (!entries.length) return <p className="mt-3 text-slate-600">No entries yet.</p>;
  return (
    <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200 text-sm">
      {entries.map((e) => (
        <li key={e.id} className="py-4">
          <p>
            <span className="font-semibold">{e.memo}</span>
            {e.reversed && <span className="text-red-800"> (reversed)</span>}
          </p>
          <p className="text-slate-600">
            {e.number}, {e.date}, by {e.posted_by}
            {ORDER_SOURCES.includes(e.source_type) && (
              <Link className="ml-2 underline" href={`/staff/orders/${e.source_id}`}>
                Open order
              </Link>
            )}
            {e.source_type.startsWith("bill") && (
              <Link className="ml-2 underline" href="/staff/finance/bills">
                Open bills
              </Link>
            )}
          </p>
          <table className="mt-2 w-full max-w-xl tabular-nums">
            <thead className="sr-only">
              <tr>
                <th>Account</th>
                <th>Debit</th>
                <th>Credit</th>
              </tr>
            </thead>
            <tbody>
              {(e.lines as Row[]).map((l, i) => (
                <tr key={i}>
                  <td className={Number(l.credit) ? "pl-6" : ""}>
                    <Link className="hover:underline" href={`/staff/finance/journal?account=${l.account}`}>
                      {l.account} {l.name}
                    </Link>
                  </td>
                  <td className="w-32 text-right">{Number(l.debit) ? naira(Number(l.debit)) : ""}</td>
                  <td className="w-32 text-right">{Number(l.credit) ? naira(Number(l.credit)) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {((e.queries ?? []) as Row[]).map((k) => (
            <div key={k.id} className="mt-3 rounded-md bg-amber-50 p-3 text-amber-950">
              <p className="font-medium">{k.question}</p>
              {k.answer && <p className="mt-1">{k.answer}</p>}
              {!k.answer && has(user, "accountant") && (
                <div className="mt-2">
                  <ActionForm action={bookAction} hidden={{ action: "answer", query_id: k.id }} submit="Send answer" tone="plain">
                    <Area label="Your answer" name="answer" />
                  </ActionForm>
                </div>
              )}
              {!k.answer && !has(user, "accountant") && <p className="mt-1">Waiting for the accountant.</p>}
            </div>
          ))}
          <div className="mt-2 flex flex-wrap gap-6 print:hidden">
            {has(user, "director") && (
              <details>
                <summary className="cursor-pointer underline">Ask about this</summary>
                <div className="mt-3">
                  <ActionForm
                    key={e.queries?.length}
                    action={bookAction}
                    hidden={{ action: "ask", entry_id: e.id }}
                    submit="Send question"
                    tone="plain"
                  >
                    <Area label="Question for the accountant" name="question" />
                  </ActionForm>
                </div>
              </details>
            )}
            {has(user, "accountant") && e.source_type === "manual" && !e.reversed && !e.reverses && (
              <details>
                <summary className="cursor-pointer underline">Reverse</summary>
                <div className="mt-3">
                  <ActionForm action={bookAction} hidden={{ action: "reverse", entry_id: e.id }} submit="Post reversing entry" tone="danger">
                    <Area label="Reason" name="note" />
                  </ActionForm>
                </div>
              </details>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
