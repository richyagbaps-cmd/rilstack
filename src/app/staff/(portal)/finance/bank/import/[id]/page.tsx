import Link from "next/link";
import { notFound } from "next/navigation";
import { twins, type DraftLine, type Method } from "../../../../../../../lib/bank-import.ts";
import { db } from "../../../../../../../lib/db.ts";
import { canSeeFinance, chart } from "../../../../../../../lib/finance.ts";
import { isOffline } from "../../../../../../../lib/offline.ts";
import { naira, today, when } from "../../../../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../../../../lib/session.ts";
import { Review } from "./review.tsx";

const METHODS: Record<Method, string> = { excel: "Excel", csv: "CSV", pdf: "PDF", picture: "a picture" };
const STATUS = { draft: "waiting to be checked", confirmed: "confirmed", discarded: "thrown away" } as Record<string, string>;

export default async function ImportPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!canSeeFinance(user)) return null;
  const { query } = await db();
  const [row] = await query(
    `select i.*, u.name as by, a.name as bank from ops.statement_imports i join ops.users u on u.id = i.created_by left join ops.accounts a on a.code = i.account where i.id::text = $1`,
    [(await params).id],
  );
  if (!row) notFound();
  await noteRead(user, `Opened the statement ${row.file_name}`);
  const kobo = (n: unknown) => (n === null ? null : Number(n));
  const lines = row.lines as DraftLine[];
  const about = `Read from ${METHODS[row.method as Method]} by ${row.by}, ${when(row.created_at)}`;
  if (row.status === "draft") {
    const banks = (await chart(query)).filter((a) => a.is_bank).map((a) => ({ code: a.code as string, name: a.name as string }));
    return (
      <div className="space-y-6">
        <div>
          <h1 className="title break-words">Check {row.file_name}</h1>
          <p className="mt-1 text-ink/75">{about}. Nothing is in the books until you confirm it.</p>
        </div>
        <Review
          key={row.account} id={row.id} method={row.method} banks={banks} now={today()}
          draft={{ account: row.account, opening: kobo(row.opening_kobo), closing: kobo(row.closing_kobo), lines }}
          already={await twins(query, row.account, lines, row.id)}
        />
      </div>
    );
  }
  const made = await query(
    `select s.*, s.date::text as day, e.number, e.id as entry from ops.statement_lines s left join ops.journal_lines l on l.id = s.journal_line_id
     left join ops.journal_entries e on e.id = l.entry_id where s.import_id = $1 order by s.date, s.created_at`,
    [row.id],
  );
  return (
    <div className="space-y-6">
      <div>
        <h1 className="title break-words">{row.file_name}</h1>
        <p className="mt-1 text-ink/75">{about}. It was {STATUS[row.status]}{row.decided_at && ` ${when(row.decided_at)}`}.</p>
      </div>
      {row.status === "confirmed" && (
        <>
          <p>
            {made.length === 1 ? "1 bank line" : `${made.length} bank lines`} in {row.bank} came from this statement.{" "}
            <Link className="underline" href={isOffline() ? "/staff/finance/assistant" : "/staff/finance/bank"}>{isOffline() ? "Sort them with the assistant" : "Go to bank matching"}</Link>
          </p>
          <ul className="card-list text-sm">
            {made.map((s) => (
              <li key={s.id} className="flex flex-wrap justify-between gap-4 py-2">
                <span>{s.day}, {s.description}{s.number ? <>, <Link className="underline" href={`/staff/finance/journal?entry=${s.entry}`}>{s.number}</Link></> : ", not matched yet"}</span>
                <strong className="tabular-nums">{naira(Number(s.amount_kobo))}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
