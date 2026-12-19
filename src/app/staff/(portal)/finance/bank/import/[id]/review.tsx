"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { problem, type Draft, type DraftLine, type Method } from "../../../../../../../lib/bank-import.ts";
import { readMoney } from "../../../../../../../lib/pages.ts";
import { naira } from "../../../../../../../lib/rules.ts";
import { burst } from "../../../../../../burst.ts";
import { decideDraft, keepDraft } from "../../../../../import-actions.ts";
import { Trouble } from "../../upload.tsx";

const plain = (kobo: number | null) => (kobo === null ? "" : (kobo / 100).toFixed(2));
const cell = "w-full rounded-xl border-2 px-2.5 py-1.5";
const YELLOW = "border-[#b07800] bg-[#ffeab0]";
const AT_A_TIME = 100;

/** Money typed by a person: whatever cannot be read stays on screen and is not saved. */
function Money({ value, name, warn, change }: { value: number | null; name: string; warn?: boolean; change: (kobo: number | null) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const bad = typed !== null && typed.trim() !== "" && readMoney(typed) === null;
  return (
    <input
      aria-label={name} aria-invalid={bad} inputMode="decimal" className={`${cell} text-right tabular-nums ${bad ? "border-red-800 bg-peach" : warn ? YELLOW : "border-ink/20 bg-white"}`}
      value={typed ?? plain(value)}
      onChange={(e) => {
        setTyped(e.target.value);
        const read = readMoney(e.target.value);
        if (read !== null || !e.target.value.trim()) change(read);
      }}
      onBlur={() => !bad && setTyped(null)}
    />
  );
}

export function Review({ id, method, banks, draft: given, already, now }: { id: string; method: Method; banks: { code: string; name: string }[]; draft: Draft; already: ("same" | "like" | "")[]; now: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState(given);
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [only, setOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [sure, setSure] = useState(false);
  const change = (next: Partial<Draft>) => {
    setDraft({ ...draft, ...next });
    setSaved("");
  };
  const set = (i: number, next: Partial<DraftLine>) =>
    change({ lines: draft.lines.map((l, n) => (n === i ? { ...l, ...next, ...(!("seen" in next) && !("off" in next) && { edited: true, seen: true }) } : l)) });

  // Each balance must be the one before it plus this line. A line left out is skipped.
  let before = draft.opening;
  const wrong = draft.lines.map((l) => {
    if (l.off) return false;
    const off = before !== null && l.balance !== null && before + l.amount !== l.balance;
    before = l.balance ?? (before === null ? null : before + l.amount);
    return off;
  });
  const reasons = draft.lines.map((l, i) => {
    if (l.off) return [];
    return [
      !/^\d{4}-\d\d-\d\d$/.test(l.on) && "No date", l.on > now && "Not happened yet", !l.amount && "No amount",
      wrong[i] && "Does not agree with the balance",
      already[i] === "same" && "Already in the app, so it will be skipped", already[i] === "like" && "Same day and amount as a line already here",
      method === "picture" && !!l.unsure?.length && !l.seen && `Not clear: ${l.unsure.join(", ")}`,
    ].filter(Boolean) as string[];
  });
  const used = draft.lines.filter((l) => !l.off);
  const sum = (way: 1 | -1) => used.reduce((t, l) => t + (l.amount * way > 0 ? Math.abs(l.amount) : 0), 0);
  const toCheck = reasons.filter((r) => r.length).length;
  const ends = draft.opening !== null ? draft.opening + sum(1) - sum(-1) : null;
  const agrees = ends !== null && draft.closing !== null && ends === draft.closing;
  const stop = problem(method, draft);
  const shown = draft.lines.map((_, i) => i).filter((i) => !only || reasons[i].length);
  const pages = Math.max(1, Math.ceil(shown.length / AT_A_TIME));
  const here = Math.min(page, pages - 1);

  const save = () =>
    start(async () => {
      setError("");
      const answer = await keepDraft(id, draft);
      if (answer.error) return setError(answer.error);
      setSaved("Saved. You can finish it later.");
      router.refresh();
    });
  const decide = (action: "confirm_statement" | "discard_statement") =>
    start(async () => {
      setError("");
      const answer = await decideDraft(id, action, draft);
      if (answer.error) return setError(answer.error);
      if (action === "discard_statement") return router.push("/staff/finance/bank");
      burst(innerWidth / 2, innerHeight * 0.55);
      router.refresh();
    });

  return (
    <div className="space-y-5">
      <section className="card grid items-end gap-4 sm:grid-cols-3">
        <label className="text-sm font-medium">
          Account
          <select className={`${cell} mt-1 border-ink/40 bg-white !py-2.5`} value={draft.account ?? ""} onChange={(e) => change({ account: e.target.value })}>
            <option value="" disabled>Choose</option>
            {banks.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
          </select>
        </label>
        <div className="text-sm font-medium">Balance at the start<div className="mt-1"><Money name="Balance at the start" value={draft.opening} change={(opening) => change({ opening })} /></div></div>
        <div className="text-sm font-medium">Balance at the end<div className="mt-1"><Money name="Balance at the end" value={draft.closing} change={(closing) => change({ closing })} /></div></div>
        <dl className="grid grid-cols-3 gap-4 text-sm sm:col-span-3">
          {[["Lines", String(used.length)], ["Money in", naira(sum(1))], ["Money out", naira(sum(-1))]].map(([name, value]) => (
            <div key={name}><dt>{name}</dt><dd className="font-bold tabular-nums sm:text-lg">{value}</dd></div>
          ))}
        </dl>
        <p className={`rounded-2xl px-4 py-3 text-sm font-medium sm:col-span-3 ${agrees ? "bg-mint" : "bg-[#ffeab0]"}`}>
          {agrees
            ? "The start, plus money in, less money out, gives the balance at the end. It all adds up."
            : ends === null || draft.closing === null
              ? "Type the first and last balance from the paper and I will check that no line is missing."
              : `The lines come to ${naira(ends)} at the end, but the statement says ${naira(draft.closing)}. They are ${naira(Math.abs(ends - draft.closing))} apart, so a line is missing, doubled or read wrongly.`}
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="chip" aria-current={!only || undefined} onClick={() => { setOnly(false); setPage(0); }}>All lines ({draft.lines.length})</button>
        <button type="button" className="chip" aria-current={only || undefined} onClick={() => { setOnly(true); setPage(0); }}>To check ({toCheck})</button>
        <p className="text-sm text-ink/75">A minus is money that left. Change anything that is wrong.</p>
      </div>
      <div className="card overflow-x-auto !px-3">
        <table className="w-full min-w-[46rem] text-sm">
          <thead>
            <tr className="border-b border-ink/40 text-left">
              <th className="p-2 font-medium">Use</th><th className="p-2 font-medium">Date</th><th className="w-full p-2 font-medium">Description</th>
              <th className="p-2 text-right font-medium">Amount</th><th className="p-2 text-right font-medium">Balance</th>
            </tr>
          </thead>
          <tbody>
            {shown.slice(here * AT_A_TIME, (here + 1) * AT_A_TIME).map((i) => {
              const l = draft.lines[i];
              const unclear = (f: string) => method === "picture" && !l.seen && !!l.unsure?.includes(f);
              return (
                <tr key={i} className={`border-b border-ink/10 align-top ${l.off ? "opacity-60" : ""}`}>
                  <td className="p-2 pt-3.5"><input type="checkbox" aria-label={`Use line ${i + 1}`} checked={!l.off} onChange={(e) => set(i, { off: !e.target.checked })} /></td>
                  <td className="p-1.5">
                    <input type="date" aria-label={`Date of line ${i + 1}`} max={now} value={l.on} onChange={(e) => set(i, { on: e.target.value })} className={`${cell} !w-36 ${unclear("date") || l.on > now || !l.on ? YELLOW : "border-ink/20 bg-white"}`} />
                  </td>
                  <td className="p-1.5">
                    <input aria-label={`Description of line ${i + 1}`} maxLength={300} value={l.description} onChange={(e) => set(i, { description: e.target.value })} className={`${cell} ${unclear("description") ? YELLOW : "border-ink/20 bg-white"}`} />
                    {reasons[i].length > 0 && <p className="mt-1 font-medium">{reasons[i].join(". ")}.</p>}
                    {(reasons[i].length > 0 || method === "picture") && l.raw && <p className="mt-0.5 text-xs text-ink/75">It said: {l.raw}</p>}
                    {method === "picture" && !!l.unsure?.length && !l.off && (
                      <label className="mt-1.5 flex items-center gap-2"><input type="checkbox" checked={!!l.seen} onChange={(e) => set(i, { seen: e.target.checked })} /> I compared this with the picture</label>
                    )}
                  </td>
                  <td className="p-1.5"><div className="w-36"><Money name={`Amount of line ${i + 1}`} value={l.amount} warn={unclear("amount") || !l.amount || wrong[i]} change={(n) => set(i, { amount: n ?? 0 })} /></div></td>
                  <td className="p-1.5"><div className="w-36"><Money name={`Balance of line ${i + 1}`} value={l.balance} warn={unclear("balance") || wrong[i]} change={(balance) => set(i, { balance })} /></div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!shown.length && <p className="p-4">Nothing needs checking.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="chip" onClick={() => change({ lines: [...draft.lines, { on: draft.lines.at(-1)?.on ?? now, description: "", amount: 0, balance: null, edited: true }] })}>Add a missing line</button>
        {pages > 1 && (
          <>
            <button type="button" className="chip disabled:opacity-60" disabled={!here} onClick={() => setPage(here - 1)}>Before</button>
            <span className="text-sm">Page {here + 1} of {pages}</span>
            <button type="button" className="chip disabled:opacity-60" disabled={here === pages - 1} onClick={() => setPage(here + 1)}>Next</button>
          </>
        )}
      </div>

      <section className="card space-y-4">
        {stop && <p className="font-medium">{stop}</p>}
        {!stop && !agrees && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /> The balances do not add up yet. I have compared the lines with the statement and want them in anyway.
          </label>
        )}
        <Trouble error={error} />
        {saved && <p role="status" className="pop rounded-2xl bg-mint px-4 py-3 text-sm font-medium">{saved}</p>}
        <div className="flex flex-wrap gap-3">
          <button disabled={busy || !!stop || (!agrees && !sure)} onClick={() => decide("confirm_statement")} className="btn bg-ink text-white disabled:bg-[#6d5c78]">
            {busy ? "Working…" : `Confirm ${used.length === 1 ? "1 line" : `${used.length} lines`}`}
          </button>
          <button disabled={busy} onClick={save} className="btn bg-sky disabled:opacity-60">Save and finish later</button>
          <details>
            <summary className="more !py-3">Throw it away</summary>
            <button disabled={busy} onClick={() => decide("discard_statement")} className="btn mt-3 bg-[#c42c0c] text-white disabled:opacity-60">Yes, throw this draft away</button>
          </details>
        </div>
      </section>
    </div>
  );
}
