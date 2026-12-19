import Link from "next/link";
import { db } from "../../../../lib/db.ts";
import { canSeeFinance, journal, overview } from "../../../../lib/finance.ts";
import { naira } from "../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../lib/session.ts";
import { Entries } from "../../entries.tsx";
import { PdfLink, Top } from "../../pieces.tsx";

const TILES = ["bg-maize", "bg-pink", "bg-sky", "bg-mint", "bg-peach"];

export default async function Finance() {
  const user = await requireUser();
  if (!canSeeFinance(user)) return null;
  await noteRead(user, "Opened the finance overview");
  const { query } = await db();
  const { cards, alerts } = await overview(query);
  const entries = await journal(query, { limit: 10 });
  const asked = (await query(
    "select count(*)::int as n from ops.ledger_queries where answer is null",
  ))[0].n as number;
  return (
    <div className="space-y-10">
      <section>
        <Top title="Finance"><PdfLink what="finance" /></Top>
        {(alerts.length > 0 || asked > 0) && (
          <ul className="mt-4 space-y-1 rounded-3xl bg-[#ffeab0] p-5 sm:p-6">
            {asked > 0 && (
              <li>
                <Link className="underline" href="/staff/finance/journal?open=1">
                  {asked === 1 ? "1 question from the director is" : `${asked} questions from the director are`} unanswered.
                </Link>
              </li>
            )}
            {alerts.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        )}
        <dl className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
          {cards.map(([label, value, href], i) => (
            <div key={label} className={`rounded-3xl p-5 ${TILES[i % TILES.length]}`}>
              <dt className="font-medium">{label}</dt>
              <dd className="mt-2 break-words text-lg font-bold tabular-nums sm:text-2xl">
                <Link className="hover:underline" href={href}>
                  {typeof value === "number" ? naira(value) : value}
                </Link>
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h2 className="heading">Latest entries</h2>
        <Entries entries={entries} user={user} />
      </section>
    </div>
  );
}
