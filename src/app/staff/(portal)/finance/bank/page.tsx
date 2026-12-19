import Link from "next/link";
import { db } from "../../../../../lib/db.ts";
import { canSeeFinance, candidates, chart } from "../../../../../lib/finance.ts";
import { covers, naira, when } from "../../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../../lib/session.ts";
import { bookAction } from "../../../actions.ts";
import { ActionForm, field } from "../../../forms.tsx";
import { BankSelect } from "../../../order-forms.tsx";
import { PdfLink, Top } from "../../../pieces.tsx";
import { Drafts, StatementUpload } from "./upload.tsx";

export default async function Bank({ searchParams }: { searchParams: Promise<{ add?: string }> }) {
  const adding = !!(await searchParams).add;
  const user = await requireUser();
  if (!canSeeFinance(user)) return null;
  await noteRead(user, "Opened bank matching");
  const { query } = await db();
  const banks = (await chart(query)).filter((a) => a.is_bank);
  const open = await query(
    `select s.*, s.date::text as day, a.name as bank from ops.statement_lines s join ops.accounts a on a.code = s.account
     where s.journal_line_id is null order by s.date desc limit 100`,
  );
  const fits = new Map<string, Awaited<ReturnType<typeof candidates>>>();
  for (const s of open) fits.set(s.id, await candidates(query, s.account, Number(s.amount_kobo)));
  const matched = await query(
    `select s.*, s.date::text as day, e.number, e.memo from ops.statement_lines s
     join ops.journal_lines l on l.id = s.journal_line_id join ops.journal_entries e on e.id = l.entry_id
     order by s.date desc limit 50`,
  );
  const missing = await query(
    `select l.id, e.number, e.memo, e.date::text as day, l.debit - l.credit as amount, a.name as bank
     from ops.journal_lines l join ops.journal_entries e on e.id = l.entry_id join ops.accounts a on a.code = l.account
     where a.is_bank and l.account <> '1000'
       and not exists (select 1 from ops.statement_lines s where s.journal_line_id = l.id)
     order by e.date desc limit 50`,
  );
  const posts = covers(user, "accountant");
  const imports = await query(
    `select i.id, i.file_name, i.method, i.status, i.created_at, a.name as bank, (select count(*)::int from ops.statement_lines s where s.import_id = i.id) as lines
     from ops.statement_imports i left join ops.accounts a on a.code = i.account order by i.created_at desc limit 50`,
  );
  return (
    <div className="space-y-10">
      <section>
        <Top title="Bank matching"><PdfLink what="bank" /></Top>
        <p className="mt-2 text-ink/75">
          Checks the bank&apos;s own statement against our books, so nothing is missing from either.
        </p>
        {posts && (
          <details className="mt-4 card" open={adding}>
            <summary className="row">Add a bank statement</summary>
            <div className="mt-4">
              <StatementUpload banks={banks.filter((b) => b.code !== "1000").map((b) => ({ code: b.code, name: b.name }))} />
            </div>
          </details>
        )}
        {posts && (
          <details className="mt-3 card">
            <summary className="row">Or type or paste the lines</summary>
            <div className="mt-4">
              <ActionForm action={bookAction} hidden={{ action: "import_statement" }} submit="Import">
                <BankSelect banks={banks} label="Account" />
                <label className="block text-sm font-medium">
                  Statement lines
                  <textarea className={`${field} font-mono text-sm`} name="lines" rows={8} placeholder={"31/12/2026, Transfer from Ada, 45,000.00\n31/12/2026, Bank charge, -52.50"} />
                  <span className="mt-1 block font-normal text-ink/75">
                    One on each line, or copied from a spreadsheet: date, description, amount. Put a minus before money that left.
                  </span>
                </label>
              </ActionForm>
            </div>
          </details>
        )}
      </section>
      <Drafts rows={imports.filter((i) => i.status === "draft")} />
      <section>
        <h2 className="heading">On the statement, not in our books ({open.length})</h2>
        {!open.length && <p className="mt-3 text-ink/75">Everything imported is matched.</p>}
        <ul className="mt-3 card-list text-sm">
          {open.map((s) => (
            <li key={s.id} className="space-y-2 py-3">
              <p>
                <span className="font-semibold tabular-nums">{naira(Number(s.amount_kobo))}</span>, {s.day}, {s.description} ({s.bank}){s.import_id && <>, <Link className="underline" href={`/staff/finance/bank/import/${s.import_id}`}>from this statement</Link></>}
              </p>
              {!fits.get(s.id)!.length ? (
                <p className="text-ink/75">No entry for this amount. Record the payment, bill or journal entry first.</p>
              ) : (
                posts && (
                  <ActionForm action={bookAction} hidden={{ action: "match", statement_id: s.id }} submit="Match" tone="plain">
                    <select className={field} name="journal_line_id" aria-label="Entry to match">
                      {fits.get(s.id)!.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.date}, {f.number}, {f.memo}
                        </option>
                      ))}
                    </select>
                  </ActionForm>
                )
              )}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="heading">In our books, not on a statement yet ({missing.length})</h2>
        <ul className="mt-3 card-list text-sm">
          {missing.map((m) => (
            <li key={m.id} className="py-2">
              <span className="font-semibold tabular-nums">{naira(Number(m.amount))}</span>, {m.day}, {m.number}, {m.memo} ({m.bank})
            </li>
          ))}
        </ul>
      </section>
      {matched.length > 0 && (
        <section>
          <h2 className="heading">Recently matched</h2>
          <ul className="mt-3 card-list text-sm">
            {matched.map((s) => (
              <li key={s.id} className="py-2">
                <span className="font-semibold tabular-nums">{naira(Number(s.amount_kobo))}</span>, {s.day}, {s.description}: {s.number}, {s.memo}{s.import_id && <>, <Link className="underline" href={`/staff/finance/bank/import/${s.import_id}`}>from this statement</Link></>}
                {posts && (
                  <details className="mt-1">
                    <summary className="more">Wrong match?</summary>
                    <div className="mt-2">
                      <ActionForm action={bookAction} hidden={{ action: "unmatch", statement_id: s.id }} submit="Undo match" tone="plain" />
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {imports.some((i) => i.status !== "draft") && (
        <section>
          <h2 className="heading">Statements added before</h2>
          <ul className="mt-3 card-list text-sm">
            {imports.filter((i) => i.status !== "draft").map((i) => (
              <li key={i.id} className="py-2">
                <Link className="font-medium underline" href={`/staff/finance/bank/import/${i.id}`}>{i.file_name}</Link>, {i.bank}, {when(i.created_at)}, {i.status === "confirmed" ? `${i.lines} lines` : "thrown away"}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
