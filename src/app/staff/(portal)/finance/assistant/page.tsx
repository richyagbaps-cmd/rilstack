import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { accountChoices, aiReady, compare, suggest } from "../../../../../lib/assistant.ts";
import { db } from "../../../../../lib/db.ts";
import { canSeeFinance, chart } from "../../../../../lib/finance.ts";
import { isOffline } from "../../../../../lib/offline.ts";
import { naira } from "../../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../../lib/session.ts";
import { Sticker } from "../../../../stickers.tsx";
import { bookAction } from "../../../actions.ts";
import { ActionForm } from "../../../forms.tsx";
import { Drafts, StatementUpload } from "../bank/upload.tsx";
import { Chat, Sorter } from "./assistant.tsx";

export const metadata: Metadata = { title: "Assistant" };

export default async function AssistantPage() {
  const user = await requireUser();
  if (!isOffline() || !canSeeFinance(user)) notFound();
  await noteRead(user, "Opened the offline assistant");
  const { query } = await db();
  const banks = (await chart(query)).filter((a) => a.is_bank && a.code !== "1000");
  const accounts = await accountChoices(query);
  const lines = await suggest(query);
  const checks = await compare(query);
  const ready = await aiReady();
  return (
    <div className="space-y-8">
      <header className="scene flex items-center gap-5">
        <div className="hop w-24 shrink-0">
          <Sticker name="mackerel" />
        </div>
        <div>
          <h1 className="title">Your assistant</h1>
          <p className="mt-1 max-w-xl">
            Give it a bank statement and it works out what each line was for. You check, then press Record. The AI runs on this
            computer and needs no internet.
          </p>
          {!ready && <p className="mt-2 font-bold">The AI is not ready yet. Uploading and recording already work. Reload this page in a minute.</p>}
        </div>
      </header>
      <section className="card">
        <h2 className="mb-4 heading">Add a bank statement</h2>
        <StatementUpload banks={banks.map((b) => ({ code: b.code, name: b.name }))} />
      </section>
      <Drafts rows={await query("select id, file_name, created_at from ops.statement_imports where status = 'draft' order by created_at desc")} />
      <Sorter lines={lines} accounts={accounts.map(({ value, label, group }) => ({ value, label, group }))} ready={ready} />
      {checks.map((c) => (
        <section key={c.code} className="card">
          <h2 className="heading">{c.name} on {new Date(`${c.to}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</h2>
          <dl className="mt-3 grid gap-4 sm:grid-cols-3">
            {[
              ["The bank says", c.closing],
              ["Our books say", c.ours],
              ["Difference", c.closing - c.ours],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="text-xl font-bold tabular-nums">{naira(value as number)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3">
            {c.closing === c.ours
              ? "They agree."
              : c.open
                ? `${c.open === 1 ? "1 bank line is" : `${c.open} bank lines are`} still to be recorded.`
                : "Every bank line is recorded, so the difference comes from before this statement or from an entry that is not on it."}
          </p>
          {c.fresh && c.opening !== null && c.opening > 0 && (
            <div className="mt-4 rounded-2xl bg-[#ffeab0] p-4">
              <p className="mb-3">
                The account already had {naira(c.opening)} when this statement began, and the books do not know that. If the owners
                put that money in, record it once here. If it came from something else, use a journal entry.
              </p>
              <ActionForm
                action={bookAction}
                hidden={{
                  action: "journal",
                  date: c.before,
                  memo: `Opening balance, ${c.name}`,
                  lines: JSON.stringify([
                    { account: c.code, debit: (c.opening / 100).toFixed(2) },
                    { account: "3000", credit: (c.opening / 100).toFixed(2) },
                  ]),
                }}
                submit="Record it as the owners' money"
                tone="plain"
              />
            </div>
          )}
        </section>
      ))}
      <Chat ready={ready} />
    </div>
  );
}
