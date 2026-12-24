import Link from "next/link";
import { notFound } from "next/navigation";
import { commissionSettings } from "../../../../../../lib/commission.ts";
import { db } from "../../../../../../lib/db.ts";
import { canSeeFinance } from "../../../../../../lib/finance.ts";
import { FIELDS, NO_CHOICES, check, dayBefore, key, type Choices, type Sheet } from "../../../../../../lib/history.ts";
import { isOffline } from "../../../../../../lib/offline.ts";
import { isSeller } from "../../../../../../lib/people.ts";
import { naira, when, type User } from "../../../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../../../lib/session.ts";
import { ActionForm } from "../../../../forms.tsx";
import { decideHistory } from "../../../../import-actions.ts";
import { Area } from "../../../../order-forms.tsx";
import { HistoryReview } from "./review.tsx";

export const maxDuration = 60;

export default async function OldRecordsImport({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!canSeeFinance(user) || isOffline()) notFound();
  const { query } = await db();
  const [row] = await query(
    `select i.*, u.name as by, c.name as confirmer from ops.data_imports i join ops.users u on u.id = i.created_by left join ops.users c on c.id = i.confirmed_by where i.id::text = $1`,
    [(await params).id],
  );
  if (!row) notFound();
  await noteRead(user, `Opened the import ${row.file_name}`);
  if (row.status === "draft") {
    const sheets = row.sheets as Sheet[];
    const choices = { ...NO_CHOICES, ...row.choices } as Choices;
    const found = await check(query, sheets, choices);
    const { resolve, known, names } = found;
    const pairs = (list: string[], answer: (name: string) => string) => list.map((name) => ({ key: key(name), name, value: answer(name) }));
    return (
      <div className="space-y-6">
        <div>
          <h1 className="title break-words">Check {row.file_name}</h1>
          <p className="mt-1 text-ink/75">Uploaded by {row.by}, {when(row.created_at)}. Nothing is in the books until you confirm it.</p>
        </div>
        <HistoryReview
          // A new answer from the server starts the screen afresh.
          key={JSON.stringify([found.problems.length, found.ask, found.totals, choices, sheets.map((s) => [s.kind, s.columns, s.off.length])])}
          id={row.id} sheets={sheets} choices={choices}
          fields={Object.fromEntries(Object.entries(FIELDS).map(([kind, all]) => [kind, Object.entries(all).map(([name, f]) => [name, f.name, !!f.must] as [string, string, boolean])]))}
          problems={found.problems} ask={found.ask} notes={found.notes} ready={found.ready} totals={found.totals}
          rate={choices.commission ? (await commissionSettings(query)).rates.field_marketer : 0}
          openingDay={found.first && dayBefore(found.first)}
          names={{
            sellers: pairs(names.sellers, resolve.seller), products: pairs(names.products, resolve.product), categories: pairs(names.categories, resolve.category),
            accounts: pairs(names.accounts, (n) => resolve.account(n, "")),
          }}
          options={{
            sellers: known.users.filter((u) => (u.active || u.historical) && isSeller(u as User)).map((u) => [u.id, `${u.name}${u.historical ? " (old records)" : ""}`]),
            products: known.products.map((p) => [p.id, p.name]),
            categories: known.accounts.filter((a) => a.type === "expense" || a.code === "1200").map((a) => [a.code, a.code === "1200" ? "Goods bought to sell" : a.name]),
            accounts: known.accounts.filter((a) => a.is_bank).map((a) => [a.code, a.name]),
          }}
          opening={found.accounts.map((code) => [code, known.accounts.find((a) => a.code === code)!.name])}
        />
      </div>
    );
  }
  const r = row.result;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="title break-words">{row.file_name}</h1>
        <p className="mt-1 text-ink/75">
          {row.status === "discarded" ? "This was thrown away, and nothing from it is in the books." : `Confirmed by ${row.confirmer}, ${when(row.confirmed_at)}.`}
          {row.status === "rolled_back" && ` Undone ${when(row.rolled_back_at)}.`}
        </p>
      </div>
      {r && (
        <section className="card space-y-4">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[["Sales", `${r.sales}, ${naira(r.sold)}`], ["Payments made", `${r.payments}, ${naira(r.spent)}`], ["Money received", naira(r.received)], ["Commission", naira(r.commission)]].map(([name, value]) => (
              <div key={name}><dt className="text-sm">{name}</dt><dd className="font-bold tabular-nums">{value}</dd></div>
            ))}
          </dl>
          {r.people?.length > 0 && <p className="text-sm">Added as past sellers, who cannot log in: {r.people.join(", ")}.</p>}
          {r.products?.length > 0 && <p className="text-sm">Added to the products, not shown on the website: {r.products.join(", ")}.</p>}
          <p className="text-sm">The invoices and waybills say they were signed automatically from old records. They never claim that a person signed them.</p>
          {row.status === "confirmed" && (
            <p className="flex flex-wrap gap-3">
              <Link className="chip !bg-sky" href={`/staff/reports?from=${r.first}&to=${r.last}`}>See these sales in the reports</Link>
              <Link className="chip !bg-sky" href="/staff/finance/report?name=cash-position">Check the account balances</Link>
            </p>
          )}
        </section>
      )}
      {row.status === "confirmed" && (
        <details className="card max-w-xl">
          <summary className="row">Undo all of this</summary>
          <div className="mt-4">
            <ActionForm action={decideHistory} hidden={{ import_id: row.id, action: "undo" }} submit="Take everything back out" tone="danger">
              <p className="text-sm text-ink/75">Every sale, payment and commission from this document is cancelled, and the books go back to what they were. The audit log keeps a record of it.</p>
              <Area label="Reason" name="note" />
            </ActionForm>
          </div>
        </details>
      )}
    </div>
  );
}
