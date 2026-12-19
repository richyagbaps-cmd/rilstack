"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Choice, Reply, Suggestion } from "../../../../../lib/assistant.ts";
import { naira } from "../../../../../lib/rules.ts";
import { burst } from "../../../../burst.ts";
import { bookAction } from "../../../actions.ts";
import { ActionForm, field } from "../../../forms.tsx";
import { guessLines, recordLines, tell } from "../../../offline-actions.ts";

const Problem = ({ text }: { text: string }) => (
  <p role="alert" className="shake mt-4 rounded-2xl bg-peach px-4 py-3 text-sm font-medium">{text}</p>
);
const Done = ({ text }: { text: string }) => (
  <p role="status" className="pop mt-4 rounded-2xl bg-mint px-4 py-3 text-sm font-medium">{text}</p>
);
const day = (value: string) =>
  new Date(`${value}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

type Account = Choice & { group: string };
type Line = Suggestion & { memo: string; tick: boolean; touched: boolean };
const toLine = (s: Suggestion): Line => ({ ...s, memo: s.description || "Bank line", tick: !!s.value && !s.guess, touched: false });

/** Every bank line that is not in the books yet, with what it was probably for. */
export function Sorter({ lines: given, accounts, ready }: { lines: Suggestion[]; accounts: Account[]; ready: boolean }) {
  const [lines, setLines] = useState(() => given.map(toLine));
  const [busy, start] = useTransition();
  const [left, setLeft] = useState(0);
  const [problem, setProblem] = useState("");
  const [result, setResult] = useState("");
  const router = useRouter();
  // New answers from the server fill in lines the person has not touched.
  const [seen, setSeen] = useState(given);
  if (given !== seen) {
    setSeen(given);
    setLines((all) =>
      given.map((g) => {
        const mine = all.find((l) => l.id === g.id);
        return mine?.touched ? mine : toLine(g);
      }),
    );
  }

  const asked = useRef(new Set<string>());
  const working = useRef(false);
  useEffect(() => {
    if (!ready || working.current) return;
    const unknown = given.filter((l) => !l.value && !l.why && !asked.current.has(l.id)).map((l) => l.id);
    if (!unknown.length) return;
    working.current = true;
    (async () => {
      for (let i = 0; i < unknown.length; i += 6) {
        const ids = unknown.slice(i, i + 6);
        setLeft(unknown.length - i);
        ids.forEach((id) => asked.current.add(id));
        const answer = await guessLines(ids);
        if (answer.error) {
          setProblem(answer.error);
          break;
        }
        setLines((all) =>
          all.map((l) => {
            const found = answer.value!.find((s) => s.id === l.id);
            return found && !l.touched ? toLine(found) : l;
          }),
        );
      }
      working.current = false;
      setLeft(0);
    })();
  }, [given, ready]);

  if (!lines.length) {
    return (
      <section className="card">
        <h2 className="heading">To record</h2>
        {result && <Done text={result} />}
        <p className="mt-2">Every bank line is in the books.</p>
      </section>
    );
  }
  const change = (id: string, next: Partial<Line>) => setLines((all) => all.map((l) => (l.id === id ? { ...l, ...next, touched: true } : l)));
  const ticked = lines.filter((l) => l.tick && l.value);
  const groups = [...new Set(accounts.map((a) => a.group))];
  const save = () =>
    start(async () => {
      setProblem("");
      const answer = await recordLines(ticked.map(({ id, value, memo }) => ({ id, value, memo })));
      if (answer.error) return setProblem(answer.error);
      const { done, problems } = answer.value!;
      if (done) burst(innerWidth / 2, innerHeight * 0.55);
      setResult(done ? `Recorded ${done === 1 ? "1 line" : `${done} lines`}.` : "");
      setProblem(problems.join(" "));
      router.refresh();
    });
  return (
    <section>
      <h2 className="heading">To record ({lines.length})</h2>
      <p className="mt-1">Ticked lines are the sure ones. Check the guesses, change what is wrong, and tick them.</p>
      {left > 0 && (
        <p role="status" className="mt-3 rounded-2xl bg-sky px-4 py-3 font-medium">
          Thinking about {left === 1 ? "1 line" : `${left} lines`}. You can work on the others while it does.
        </p>
      )}
      <ul className="mt-4 space-y-3">
        {lines.map((l) => (
          <li key={l.id} className={`rounded-3xl p-4 sm:p-5 ${l.tick && l.value ? "bg-mint" : "bg-white"}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <p className="min-w-0 flex-1 basis-60 break-words font-bold">{l.description || "No description"}</p>
              <p className="font-bold tabular-nums">{naira(Math.abs(l.amount))} {l.amount < 0 ? "out" : "in"}</p>
            </div>
            <p className="text-sm">{day(l.day)}, {l.bank}</p>
            <div className="mt-3 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <label className="min-w-0 text-sm font-medium">
                What was it for?
                <select
                  className={field}
                  value={l.value}
                  onChange={(e) => change(l.id, { value: e.target.value, tick: !!e.target.value, why: "", guess: false })}
                >
                  <option value="">Leave for later</option>
                  {l.own.length > 0 && (
                    <optgroup label="Same amount">
                      {l.own.map((c) => (
                        <option key={c.value} value={c.value}>{c.label}</option>
                      ))}
                    </optgroup>
                  )}
                  {groups.map((g) => (
                    <optgroup key={g} label={g}>
                      {accounts.filter((a) => a.group === g).map((a) => (
                        <option key={a.value} value={a.value}>{a.label}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="min-w-0 text-sm font-medium">
                Note in the books
                <input className={field} maxLength={300} value={l.memo} onChange={(e) => change(l.id, { memo: e.target.value })} />
              </label>
              <label className="flex items-center gap-2 pb-3 font-bold">
                <input
                  type="checkbox"
                  className="h-6 w-6"
                  checked={l.tick && !!l.value}
                  disabled={!l.value}
                  onChange={(e) => change(l.id, { tick: e.target.checked })}
                />
                Right
              </label>
            </div>
            {l.why && <p className="mt-2 text-sm">{l.why}{l.guess && l.value ? ". Please check it." : ""}</p>}
          </li>
        ))}
      </ul>
      {problem && <Problem text={problem} />}
      {result && <Done text={result} />}
      <div className="sticky bottom-24 mt-4 lg:bottom-4">
        <button
          disabled={busy || !ticked.length}
          onClick={save}
          className="btn w-full bg-ink text-lg text-white ring-4 ring-[#e3f3fd] disabled:bg-[#6d5c78]"
        >
          {busy ? "Recording…" : ticked.length ? `Record ${ticked.length === 1 ? "1 line" : `${ticked.length} lines`}` : "Tick the lines that are right"}
        </button>
      </div>
    </section>
  );
}

type Said = { mine: string } | Reply | { error: string };
const EXAMPLES = ["How much did we spend on transport this month?", "Paid 20,000 cash for fuel yesterday", "Who owes us money?"];
const code = (choice: Choice) => choice.value;

export function Chat({ ready }: { ready: boolean }) {
  const [said, setSaid] = useState<Said[]>([]);
  const [words, setWords] = useState("");
  const [busy, start] = useTransition();
  const router = useRouter();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (said.length) end.current?.scrollIntoView({ block: "nearest" });
  }, [said]);
  const send = (text: string) => {
    if (!text.trim() || busy) return;
    setWords("");
    setSaid((all) => [...all, { mine: text }]);
    start(async () => {
      const answer = await tell(text);
      setSaid((all) => [...all, answer.error ? { error: answer.error } : answer.value!]);
      if (answer.value?.kind === "sort") router.refresh();
    });
  };
  return (
    <section className="card">
      <h2 className="heading">Tell it or ask it</h2>
      {!said.length && (
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          {EXAMPLES.map((t) => (
            <button key={t} disabled={!ready} onClick={() => send(t)} className="chip !bg-sky text-left disabled:opacity-60">{t}</button>
          ))}
        </div>
      )}
      <div className="mt-4 space-y-3" aria-live="polite">
        {said.map((s, i) =>
          "mine" in s ? (
            <p key={i} className="ml-auto w-fit max-w-[85%] break-words rounded-3xl bg-ink px-5 py-3 text-white">{s.mine}</p>
          ) : "error" in s ? (
            <p key={i} className="w-fit max-w-[85%] rounded-3xl bg-peach px-5 py-3">{s.error}</p>
          ) : (
            <div key={i} className="w-fit max-w-[92%] rounded-3xl bg-sky px-5 py-3">
              <p className="break-words">{s.text}</p>
              {s.kind === "say" && s.link && (
                <Link href={s.link} className="mt-1 inline-block font-bold underline">See where that comes from</Link>
              )}
              {s.kind === "entry" && (
                <div className="mt-3 rounded-2xl bg-white p-4">
                  <p className="text-xl font-bold tabular-nums">{naira(s.amount)}</p>
                  <p>{s.memo}, {day(s.date)}</p>
                  <p className="mb-3">From {s.credit.label} to {s.debit.label}</p>
                  <ActionForm
                    action={bookAction}
                    hidden={{
                      action: "journal",
                      date: s.date,
                      memo: s.memo,
                      lines: JSON.stringify([
                        { account: code(s.debit), debit: (s.amount / 100).toFixed(2) },
                        { account: code(s.credit), credit: (s.amount / 100).toFixed(2) },
                      ]),
                    }}
                    submit="Record"
                  />
                </div>
              )}
            </div>
          ),
        )}
        {busy && <p role="status" className="w-fit rounded-3xl bg-sky px-5 py-3">Thinking…</p>}
        <div ref={end} />
      </div>
      <form
        className="mt-4 flex gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(words);
        }}
      >
        <label className="min-w-0 flex-1">
          <span className="sr-only">Message</span>
          <input className={`${field} !mt-0`} value={words} maxLength={500} onChange={(e) => setWords(e.target.value)} placeholder="The transfers to Musa are for diesel" />
        </label>
        <button disabled={busy || !ready} className="btn bg-ink text-white disabled:opacity-60">Send</button>
      </form>
    </section>
  );
}
