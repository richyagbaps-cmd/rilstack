"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { headings, readDay, readMoney, type Columns } from "../../../../../lib/pages.ts";
import { when } from "../../../../../lib/rules.ts";
import { field } from "../../../forms.tsx";
import { pictureStatement, uploadStatement, type Uploaded } from "../../../import-actions.ts";
import { isPicture, readPictures } from "../../../read-picture.ts";

const MEANINGS: [string, string][] = [
  ["", "Not needed"], ["date", "Date"], ["words", "Description"], ["out", "Money out (debit)"], ["in", "Money in (credit)"], ["amount", "Amount, in or out"], ["way", "Says if it is in or out"], ["balance", "Balance"],
];

/** The same for statements and old records: files that hold text go to the app, and pictures are read here first. */
export function useReader() {
  const [busy, start] = useTransition();
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const run = (work: (tell: (line: string) => void) => Promise<string | void>) =>
    start(async () => {
      setError("");
      try {
        const problem = await work(setProgress);
        if (problem) setError(problem);
      } catch (caught) {
        setError(caught instanceof Error && caught.message.length < 200 ? caught.message : "That file could not be read. Try another one.");
      }
      setProgress("");
    });
  return { busy, progress, error, run };
}

export const PhotoTips = () => (
  <details className="text-sm">
    <summary className="more">Taking a good picture</summary>
    <ul className="mt-3 list-disc space-y-1 pl-5">
      <li>Lay the page flat on a table, in good light, with no shadow across it.</li>
      <li>Hold the phone straight above, with the whole page in the picture and nothing else.</li>
      <li>Take one picture for each page, and check that you can read the small numbers yourself.</li>
      <li>If the bank&apos;s app gives you Excel or PDF, use that instead. It is far more exact.</li>
    </ul>
  </details>
);

export const Reading = ({ progress }: { progress: string }) =>
  progress ? <p role="status" className="rounded-lg bg-sky px-4 py-3 font-medium">{progress}. Keep this page open.</p> : null;
export const Trouble = ({ error }: { error: string }) =>
  error ? <p role="alert" className="rounded-lg bg-peach px-4 py-3 text-sm font-medium">{error}</p> : null;

export function StatementUpload({ banks }: { banks: { code: string; name: string }[] }) {
  const router = useRouter();
  const { busy, progress, error, run } = useReader();
  // The first lines of a file whose columns the app does not know, and the form that sent it.
  const [unknown, setUnknown] = useState<{ rows: string[][]; form: FormData } | null>(null);
  const go = (answer: Uploaded) => {
    if (answer.id) router.push(`/staff/finance/bank/import/${answer.id}`);
    return answer.error;
  };
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    run(async (tell) => {
      const files = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
      if (!files.length) return "Choose the statement first.";
      if (!form.get("account")) return "Choose which account this statement is for.";
      const asPicture = form.get("picture") === "on" || files.every(isPicture);
      const read = async () =>
        go(await pictureStatement(files.map((f) => f.name).join(", "), String(form.get("account")), await readPictures(files, tell, String(form.get("password") ?? "") || undefined)));
      if (asPicture) return read();
      if (files.length > 1) return "Choose one file at a time. Only pictures can go together.";
      tell("Reading the file");
      const answer = await uploadStatement(form);
      if (answer.scan) return read();
      if (answer.rows) return setUnknown({ rows: answer.rows, form });
      return go(answer);
    });
  };
  if (unknown) {
    return (
      <Mapping
        rows={unknown.rows} busy={busy} error={error} back={() => setUnknown(null)}
        done={(columns) => {
          unknown.form.set("columns", JSON.stringify(columns));
          run(async () => {
            const answer = await uploadStatement(unknown.form);
            return answer.rows ? "No transactions were found with those columns. Check the date and the amounts." : go(answer);
          });
        }}
      />
    );
  }
  return (
    <form onSubmit={send} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Which account is it for?
          <select className={field} name="account" defaultValue={banks.length === 1 ? banks[0].code : ""}>
            <option value="" disabled>Choose</option>
            {banks.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          The statement
          <input className={field} type="file" name="file" multiple accept=".xlsx,.xls,.csv,.txt,.pdf,image/*" />
          <span className="mt-1 block font-normal text-ink/75">Excel or CSV is best. PDF works too, and pictures if there is nothing else.</span>
        </label>
        <label className="text-sm font-medium">
          File password, if it has one
          <input className={field} type="password" name="password" autoComplete="off" />
        </label>
        <label className="flex items-center gap-2 self-end pb-3 text-sm">
          <input type="checkbox" name="picture" /> Read a PDF as a picture. Use this when its text comes out wrong.
        </label>
      </div>
      <Reading progress={progress} />
      <Trouble error={error} />
      <div className="flex flex-wrap items-center gap-4">
        <button disabled={busy} className="btn bg-brand text-onbrand disabled:opacity-60">{busy ? "Reading…" : "Read it"}</button>
        <PhotoTips />
      </div>
      <p className="text-sm text-ink/75">Nothing goes into the books yet. You check every line first. Pictures are read on this device and are not sent anywhere.</p>
    </form>
  );
}

/** Asked once for each bank, and remembered. */
function Mapping({ rows, done, back, busy, error }: { rows: string[][]; done: (m: { at: number; columns: Columns; head: string[] }) => void; back: () => void; busy: boolean; error: string }) {
  const width = Math.max(...rows.map((r) => r.length));
  const guess = headings(rows);
  // The line above the first one with both a date and an amount is the line of headings.
  const first = rows.findIndex((r) => r.some((c) => readDay(c)) && r.some((c) => readMoney(c) !== null && /[.,]\d\d$/.test(c)));
  const [at, setAt] = useState(guess?.at ?? Math.max(first, 0) - 1);
  const [means, setMeans] = useState<string[]>(() => Array.from({ length: width }, (_, i) => Object.entries(guess?.columns ?? {}).find(([, n]) => n === i)?.[0] ?? ""));
  return (
    <div className="space-y-4">
      <p>This file sets out its columns in a way I do not know. Say what each one is. I will remember it for this account.</p>
      <label className="block text-sm font-medium">
        The headings are on
        <select className={field} value={at} onChange={(e) => setAt(Number(e.target.value))}>
          <option value={-1}>There are no headings</option>
          {rows.map((r, i) => <option key={i} value={i}>Line {i + 1}: {r.filter(Boolean).join(", ").slice(0, 70)}</option>)}
        </select>
      </label>
      <div className="overflow-x-auto">
        <table className="text-sm">
          <thead>
            <tr>
              {means.map((m, i) => (
                <th key={i} className="min-w-40 p-1 text-left font-normal">
                  <select aria-label={`Column ${i + 1}`} className={`${field} ${m ? "!bg-mint" : ""}`} value={m} onChange={(e) => setMeans(means.map((x, n) => (n === i ? e.target.value : x === e.target.value ? "" : x)))}>
                    {MEANINGS.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                  </select>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, n) => (
              <tr key={n} className={`border-b border-ink/10 ${n === at ? "font-bold" : n < at ? "text-ink/75" : ""}`}>
                {means.map((_, i) => <td key={i} className="p-2">{r[i]}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Trouble error={error} />
      <div className="flex flex-wrap gap-3">
        <button disabled={busy} className="btn bg-brand text-onbrand disabled:opacity-60" onClick={() => done({ at, head: rows[at] ?? [], columns: Object.fromEntries(means.flatMap((m, i) => (m ? [[m, i]] : []))) })}>
          {busy ? "Reading…" : "Read it this way"}
        </button>
        <button disabled={busy} className="btn bg-ink/10" onClick={back}>Choose another file</button>
      </div>
    </div>
  );
}

export function Drafts({ rows }: { rows: { id?: string; file_name?: string; created_at?: string | Date }[] }) {
  if (!rows.length) return null;
  return (
    <section>
      <h2 className="heading">Statements waiting to be checked</h2>
      <ul className="card-list mt-3">
        {rows.map((r) => (
          <li key={r.id} className="py-3">
            <Link className="font-bold underline" href={`/staff/finance/bank/import/${r.id}`}>{r.file_name}</Link>, uploaded {when(r.created_at!)}
          </li>
        ))}
      </ul>
    </section>
  );
}
