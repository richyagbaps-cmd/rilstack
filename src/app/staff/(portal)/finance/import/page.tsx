import Link from "next/link";
import { db } from "../../../../../lib/db.ts";
import { canSeeFinance } from "../../../../../lib/finance.ts";
import { isOffline } from "../../../../../lib/offline.ts";
import { naira, when } from "../../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../../lib/session.ts";
import { HistoryUpload } from "./upload.tsx";

export const maxDuration = 60;
const STATUS = { draft: "Waiting to be checked", confirmed: "In the books", discarded: "Thrown away", rolled_back: "Undone" } as Record<string, string>;

export default async function OldRecords() {
  const user = await requireUser();
  if (!canSeeFinance(user)) return null;
  if (isOffline()) return <p className="card">Bring in old records on the live site. They reach this computer with the next update.</p>;
  await noteRead(user, "Opened the import of old records");
  const rows = await (await db()).query(
    "select i.id, i.file_name, i.status, i.result, i.created_at, u.name as by from ops.data_imports i join ops.users u on u.id = i.created_by order by i.created_at desc limit 50",
  );
  return (
    <div className="space-y-8">
      <h1 className="title">Bring in old records</h1>
      <section className="card">
        <p className="mb-4 max-w-2xl">
          For sales, payments and money received from before this app. I read the document, you check every row, and only then does it go into the books. If it turns out wrong, one button takes all of it out again.
        </p>
        <HistoryUpload />
        <details className="mt-5">
          <summary className="more">What the document needs</summary>
          <div className="mt-3 space-y-2 text-sm">
            <p><strong>Each sale:</strong> date, customer, product, quantity, price for one, total, and who sold it.</p>
            <p><strong>Each payment you made:</strong> date, who was paid, amount, cash, cheque or transfer, what it was for, and the account it left from. A cheque needs its number.</p>
            <p><strong>Money you received:</strong> date, who paid, amount, how, and the account it came into. It can also be on the same row as the sale.</p>
            <p>Excel is best, with one sheet for each of these. You will also be asked what was in each account on the day before the first record.</p>
          </div>
        </details>
      </section>
      {rows.length > 0 && (
        <section>
          <h2 className="heading">Brought in before</h2>
          <ul className="card-list mt-3">
            {rows.map((r) => (
              <li key={r.id} className="py-3">
                <Link className="font-bold underline" href={`/staff/finance/import/${r.id}`}>{r.file_name}</Link>
                <p className="text-sm text-ink/75">
                  {STATUS[r.status]}. Uploaded by {r.by}, {when(r.created_at)}.
                  {r.result && ` ${r.result.sales} sales worth ${naira(r.result.sold)}, ${r.result.payments} payments of ${naira(r.result.spent)}.`}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
