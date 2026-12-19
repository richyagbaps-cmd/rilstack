"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import type { Changes, Choices, Problem, Sheet, SheetKind } from "../../../../../../lib/history.ts";
import { naira } from "../../../../../../lib/rules.ts";
import { ActionForm, field } from "../../../../forms.tsx";
import { decideHistory, keepHistory } from "../../../../import-actions.ts";
import { Trouble } from "../../bank/upload.tsx";

type Name = { key: string; name: string; value: string };
type Group = "sellers" | "products" | "categories" | "accounts";
const KINDS: Record<SheetKind, string> = { sales: "Sales", payments: "Payments we made", receipts: "Money we received", skip: "Leave this sheet out" };
const ABOUT: Record<Group, [string, string]> = {
  sellers: ["Who sold", "Match each name to your staff. Someone who has left is added by name only and can never log in, but still earns commission."],
  products: ["Products", "Match each name to your price list, or add it. New ones stay off the website until you show them."],
  categories: ["What payments were for", "Choose where each kind of spending belongs."],
  accounts: ["Bank and cash accounts", "Choose the account each name stands for."],
};
const AT_A_TIME = 50;

export function HistoryReview({ id, sheets, choices: given, fields, problems, ask, notes, ready, totals, rate, openingDay, names, options, opening }: {
  id: string; sheets: Sheet[]; choices: Choices; fields: Record<string, [string, string, boolean][]>; problems: Problem[]; ask: string[]; notes: string[]; ready: boolean;
  totals: { sales: number; sold: number; payments: number; spent: number; received: number }; rate: number; openingDay: string | null;
  names: Record<Group, Name[]>; options: Record<Group, [string, string][]>; opening: [string, string][];
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const [at, setAt] = useState(() => Math.max(0, sheets.findIndex((s) => s.kind !== "skip")));
  const [only, setOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [fill, setFill] = useState({ field: "", value: "" });
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [off, setOff] = useState<Record<number, number[]>>({});
  const [kinds, setKinds] = useState<Record<number, SheetKind>>({});
  const [columns, setColumns] = useState<Record<number, Record<string, number>>>({});
  // New names are suggested as new people and products; the person still has to save it.
  const suggested = useMemo(() => {
    const next: Choices = { ...given, sellers: { ...given.sellers }, products: { ...given.products } };
    for (const group of ["sellers", "products"] as const) for (const n of names[group]) if (!n.value) next[group][n.key] = "new";
    return next;
  }, [given, names]);
  const [choices, setChoices] = useState(suggested);
  const dirty =
    Object.keys(edits).length > 0 || Object.keys(off).length > 0 || Object.keys(kinds).length > 0 || Object.keys(columns).length > 0 || JSON.stringify(choices) !== JSON.stringify(given);

  const wrong = useMemo(() => {
    const map = new Map<string, Problem[]>();
    for (const p of problems) map.set(`${p.sheet}|${p.row}`, [...(map.get(`${p.sheet}|${p.row}`) ?? []), p]);
    return map;
  }, [problems]);
  const sheet = sheets[at];
  const kind = kinds[at] ?? sheet.kind;
  const map = columns[at] ?? (kinds[at] ? {} : sheet.columns);
  const left = off[at] ?? sheet.off;
  const width = Math.max(sheet.headers.length, ...Object.values(map).map((n) => n + 1));
  const value = (r: number, c: number) => edits[`${at}|${r}|${c}`] ?? sheet.rows[r][c] ?? "";
  const put = (r: number, c: number, text: string) => setEdits((all) => ({ ...all, [`${at}|${r}|${c}`]: text }));
  const rows = sheet.rows.map((_, i) => i).filter((i) => !only || (wrong.has(`${at}|${i}`) && !left.includes(i)));
  const pages = Math.max(1, Math.ceil(rows.length / AT_A_TIME));
  const here = Math.min(page, pages - 1);
  const bad = problems.filter((p) => p.row >= 0).length;

  const choose = (group: Group, name: string, answer: string) => setChoices({ ...choices, [group]: { ...choices[group], [name]: answer } });
  const setColumn = (c: number, name: string) => {
    const next = Object.fromEntries(Object.entries(map).filter(([f, n]) => n !== c && f !== name));
    if (name) next[name] = c;
    setColumns({ ...columns, [at]: next });
  };
  const missing = kind === "skip" ? [] : (fields[kind] ?? []).filter(([f]) => !(f in map));
  const fillEmpty = () => {
    const c = map[fill.field];
    if (c === undefined || !fill.value.trim()) return;
    const next = { ...edits };
    sheet.rows.forEach((_, r) => {
      if (!left.includes(r) && !value(r, c).trim()) next[`${at}|${r}|${c}`] = fill.value;
    });
    setEdits(next);
  };
  const save = () =>
    start(async () => {
      setError("");
      const changes: Changes = {
        edits: Object.entries(edits).map(([k, text]) => {
          const [s, row, column] = k.split("|").map(Number);
          return { sheet: s, row, column, value: text };
        }),
        off, kinds, columns, choices,
      };
      const answer = await keepHistory(id, changes);
      if (answer.error) return setError(answer.error);
      setEdits({});
      setOff({});
      setKinds({});
      setColumns({});
      router.refresh();
    });

  return (
    <div className="space-y-6">
      <section className={`rounded-3xl p-5 sm:p-6 ${ready && !dirty ? "bg-mint" : "bg-[#ffeab0]"}`}>
        <h2 className="heading">{ready ? (dirty ? "You changed something. Save to check it again." : "Everything checks out") : "Before this can go in"}</h2>
        {!ready && (
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {bad > 0 && (
              <li>
                {bad === 1 ? "1 thing on the rows has" : `${bad.toLocaleString("en-NG")} things on the rows have`} to be put right.{" "}
                <button type="button" className="underline" onClick={() => { setOnly(true); setPage(0); setAt(problems.find((p) => p.row >= 0)!.sheet); }}>Show me</button>
              </li>
            )}
            {problems.filter((p) => p.row < 0).map((p) => <li key={p.text}>{p.text}</li>)}
            {ask.slice(0, 12).map((a) => <li key={a}>{a}</li>)}
            {ask.length > 12 && <li>And {ask.length - 12} more below.</li>}
          </ul>
        )}
        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            ["Sales", `${totals.sales.toLocaleString("en-NG")}, ${naira(totals.sold)}`], ["Payments made", `${totals.payments.toLocaleString("en-NG")}, ${naira(totals.spent)}`],
            ["Money received", naira(totals.received)], ["Commission on them", rate ? naira(Math.round((totals.sold * rate) / 100)) : "None"],
          ].map(([name, text]) => <div key={name}><dt className="text-sm">{name}</dt><dd className="font-bold tabular-nums">{text}</dd></div>)}
        </dl>
        {notes.length > 0 && <ul className="mt-4 space-y-1 text-sm">{notes.slice(0, 15).map((n) => <li key={n}>Worth a look: {n}</li>)}</ul>}
      </section>

      <section className="card space-y-5">
        <h2 className="heading">A few questions</h2>
        <fieldset className="text-sm">
          <legend className="font-medium">How are customers&apos; payments written in this document?</legend>
          <div className="mt-2 space-y-2">
            {([["inside", "On the same row as the sale. Every sale was paid in full."], ["separate", "On a sheet or rows of their own."], ["none", "They are not in it. The customers still owe for these sales."]] as const).map(([v, text]) => (
              <label key={v} className="flex items-center gap-2">
                <input type="radio" className="h-5 w-5 accent-ink" name="receipts" checked={choices.receipts === v} onChange={() => setChoices({ ...choices, receipts: v })} /> {text}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={choices.commission} onChange={(e) => setChoices({ ...choices, commission: e.target.checked })} /> These sales earn commission for whoever sold them
        </label>
        {opening.length > 0 && openingDay && (
          <fieldset>
            <legend className="text-sm font-medium">What was in each account at the end of {openingDay}, the day before the first record?</legend>
            <div className="mt-1 grid gap-4 sm:grid-cols-2">
              {opening.map(([code, name]) => (
                <label key={code} className="text-sm">
                  {name} (₦)
                  <input className={field} inputMode="decimal" value={choices.opening[code] ?? ""} onChange={(e) => setChoices({ ...choices, opening: { ...choices.opening, [code]: e.target.value } })} />
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {(Object.keys(ABOUT) as Group[]).map((group) => names[group].length > 0 && (
          <details key={group} open={names[group].some((n) => !n.value)}>
            <summary className="row">{ABOUT[group][0]} ({names[group].length})</summary>
            <p className="soft mt-1 text-sm">{ABOUT[group][1]}</p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {names[group].map((n) => {
                const now = choices[group][n.key] ?? n.value;
                return (
                  <label key={n.key} className="min-w-0 text-sm">
                    <span className="font-medium">{n.name || "Rows with no account written"}</span>
                    <select className={`${field} ${now ? "" : "!border-[#b07800] !bg-[#ffeab0]"}`} value={now} onChange={(e) => choose(group, n.key, e.target.value)}>
                      <option value="">Choose</option>
                      {group === "sellers" && <option value="new">Add {n.name} as a past seller</option>}
                      {group === "sellers" && <option value="director">Nobody knows. Give it to the director</option>}
                      {group === "products" && <option value="new">Add {n.name} as a new product</option>}
                      {options[group].map(([v, text]) => <option key={v} value={v}>{text}</option>)}
                    </select>
                  </label>
                );
              })}
            </div>
          </details>
        ))}
      </section>

      <section className="space-y-4">
        <nav className="flex flex-wrap gap-2" aria-label="Sheets">
          {sheets.map((s, i) => (
            <button key={i} type="button" className="chip" aria-current={i === at || undefined} onClick={() => { setAt(i); setPage(0); }}>
              {s.name} ({s.rows.length - (off[i] ?? s.off).length})
            </button>
          ))}
        </nav>
        <div className="card space-y-4">
          <div className="flex flex-wrap items-end gap-4">
            <label className="text-sm font-medium">
              This sheet holds
              <select className={field} value={kind} onChange={(e) => { setKinds({ ...kinds, [at]: e.target.value as SheetKind }); setColumns(Object.fromEntries(Object.entries(columns).filter(([i]) => Number(i) !== at))); }}>
                {Object.entries(KINDS).map(([v, text]) => <option key={v} value={v}>{text}</option>)}
              </select>
            </label>
            {missing.length > 0 && !kinds[at] && (
              <label className="text-sm font-medium">
                Add a column the document does not have
                <select className={field} value="" onChange={(e) => e.target.value && setColumns({ ...columns, [at]: { ...map, [e.target.value]: width } })}>
                  <option value="">Choose</option>
                  {missing.map(([f, name, must]) => <option key={f} value={f}>{name}{must ? " (needed)" : ""}</option>)}
                </select>
              </label>
            )}
            <div className="flex flex-wrap gap-2 pb-1">
              <button type="button" className="chip !bg-[#e3f3fd] aria-[current]:!bg-ink" aria-current={!only || undefined} onClick={() => { setOnly(false); setPage(0); }}>All rows</button>
              <button type="button" className="chip !bg-[#e3f3fd] aria-[current]:!bg-ink" aria-current={only || undefined} onClick={() => { setOnly(true); setPage(0); }}>To put right</button>
            </div>
          </div>
          {kind !== "skip" && !kinds[at] && (
            <details>
              <summary className="more">Fill in the empty ones all at once</summary>
              <div className="mt-3 grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]">
                <label className="text-sm font-medium">
                  Column
                  <select className={field} value={fill.field} onChange={(e) => setFill({ ...fill, field: e.target.value })}>
                    <option value="">Choose</option>
                    {(fields[kind] ?? []).filter(([f]) => f in map).map(([f, name]) => <option key={f} value={f}>{name}</option>)}
                  </select>
                </label>
                <label className="text-sm font-medium">
                  What to put
                  <input className={field} value={fill.value} onChange={(e) => setFill({ ...fill, value: e.target.value })} />
                </label>
                <button type="button" className="btn bg-sky" onClick={fillEmpty}>Fill them in</button>
              </div>
            </details>
          )}
          {kinds[at] ? <p>Save to see this sheet again with its new columns.</p> : kind === "skip" ? <p className="soft">This sheet will not be used.</p> : (
            <div className="overflow-x-auto">
              <table className="text-sm">
                <thead>
                  <tr className="border-b border-ink/40 text-left align-bottom">
                    <th className="p-2 font-medium">Use</th>
                    {Array.from({ length: width }, (_, c) => {
                      const f = Object.entries(map).find(([, n]) => n === c)?.[0] ?? "";
                      return (
                        <th key={c} className="min-w-36 p-1 font-normal">
                          <span className="block truncate px-1 text-xs">{sheet.headers[c] || "New column"}</span>
                          <select aria-label={`What ${sheet.headers[c] || "the new column"} holds`} className={`w-full rounded-xl border-2 px-2 py-1 ${f ? "border-ink/40 bg-mint" : "border-ink/20 bg-white"}`} value={f} onChange={(e) => setColumn(c, e.target.value)}>
                            <option value="">Not used</option>
                            {(fields[kind] ?? []).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
                          </select>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(here * AT_A_TIME, (here + 1) * AT_A_TIME).map((r) => {
                    const out = left.includes(r);
                    const found = out ? [] : (wrong.get(`${at}|${r}`) ?? []);
                    return (
                      <tr key={r} className={`border-b border-ink/10 align-top ${out ? "opacity-60" : ""}`}>
                        <td className="p-2 pt-3">
                          <input type="checkbox" aria-label={`Use row ${r + 1}`} checked={!out} onChange={() => setOff({ ...off, [at]: out ? left.filter((n) => n !== r) : [...left, r] })} />
                        </td>
                        {Array.from({ length: width }, (_, c) => {
                          const f = Object.entries(map).find(([, n]) => n === c)?.[0];
                          const trouble = found.filter((p) => p.field && p.field === f);
                          return (
                            <td key={c} className="p-1">
                              <input
                                aria-label={`${sheet.headers[c] || "New column"}, row ${r + 1}`} aria-invalid={trouble.length > 0} value={value(r, c)} onChange={(e) => put(r, c, e.target.value)}
                                className={`w-full min-w-32 rounded-xl border-2 px-2.5 py-1.5 ${trouble.length ? "border-[#b07800] bg-[#ffeab0]" : "border-ink/20 bg-white"}`}
                              />
                              {trouble.map((p) => <p key={p.text} className="mt-1 max-w-56 text-xs font-medium">{p.text}</p>)}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!rows.length && <p className="p-3">Nothing to put right on this sheet.</p>}
            </div>
          )}
          {pages > 1 && kind !== "skip" && (
            <div className="flex items-center gap-3 text-sm">
              <button type="button" className="chip !bg-sky disabled:opacity-60" disabled={!here} onClick={() => setPage(here - 1)}>Before</button>
              Page {here + 1} of {pages}
              <button type="button" className="chip !bg-sky disabled:opacity-60" disabled={here === pages - 1} onClick={() => setPage(here + 1)}>Next</button>
            </div>
          )}
        </div>
      </section>

      <section className="card space-y-4">
        <Trouble error={error} />
        {dirty || !ready ? (
          <button disabled={busy || !dirty} onClick={save} className="btn bg-ink text-white disabled:bg-[#6d5c78]">{busy ? "Checking…" : dirty ? "Save and check again" : "Put right what is listed at the top"}</button>
        ) : (
          <ActionForm action={decideHistory} hidden={{ import_id: id, action: "confirm" }} submit="Confirm and put it in the books" wide>
            <p className="text-sm text-ink/75">
              All of it goes in together. The invoices and waybills are marked as signed automatically from old records, with the director named as the one who allowed it. You can undo the whole import afterwards.
            </p>
          </ActionForm>
        )}
        <details>
          <summary className="more">Throw this away</summary>
          <div className="mt-3">
            <ActionForm action={decideHistory} hidden={{ import_id: id, action: "discard" }} submit="Yes, throw this draft away" tone="danger" />
          </div>
        </details>
      </section>
    </div>
  );
}
