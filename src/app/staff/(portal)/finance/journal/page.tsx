import { db } from "../../../../../lib/db.ts";
import { canSeeFinance, chart, journal } from "../../../../../lib/finance.ts";
import { covers, naira, today } from "../../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../../lib/session.ts";
import { bookAction } from "../../../actions.ts";
import { Entries } from "../../../entries.tsx";
import { ActionForm, JournalLines } from "../../../forms.tsx";
import { Text } from "../../../order-forms.tsx";
import { HowPaid, PdfLink, Top } from "../../../pieces.tsx";

type Search = { account?: string; source?: string; entry?: string; open?: string; add?: string };

export default async function Journal({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  if (!canSeeFinance(user)) return null;
  const { account, source, entry, open, add } = await searchParams;
  await noteRead(user, "Opened the journal");
  const { query } = await db();
  const accounts = await chart(query);
  const entries = (await journal(query, { account, source, entry, limit: open ? 5000 : 200 })).filter(
    (e) => !open || e.queries?.some((k: { answer: string | null }) => !k.answer),
  );
  const chosen = accounts.find((a) => a.code === account);
  return (
    <div className="space-y-10">
      <section>
        <Top title={chosen ? `${chosen.code} ${chosen.name}` : "Journal"}>
          <PdfLink what="journal" with={{ account, source }} />
        </Top>
        {chosen && <p className="mt-1">Balance {naira(chosen.balance)}</p>}
        {covers(user, "accountant") && !account && !source && !entry && !open && (
          <details className="mt-4 card" open={!!add}>
            <summary className="row">Post a manual entry</summary>
            <div className="mt-4">
              <ActionForm key={entries[0]?.id} action={bookAction} hidden={{ action: "journal" }} submit="Post entry">
                <p className="text-sm text-ink/75">
                  Orders and bills post themselves. Use this for opening balances and adjustments. A posted entry cannot be edited, only reversed.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Text label="Date" name="date" type="date" value={today()} />
                  <Text label="Description" name="memo" />
                  <Text label="Who was paid, if money went out (optional)" name="payee" />
                  <HowPaid empty="Not a payment" />
                </div>
                <JournalLines accounts={accounts.map(({ code, name }) => ({ code, name }))} />
              </ActionForm>
            </div>
          </details>
        )}
        <Entries entries={entries} user={user} />
        {entries.length === 200 && <p className="mt-3 text-sm text-ink/75">Showing the latest 200.</p>}
      </section>
    </div>
  );
}
