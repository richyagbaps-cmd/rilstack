"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import type { HelperReply } from "../../lib/helper.ts";
import { field } from "./forms.tsx";
import { askHelper } from "./helper-actions.ts";

type Said = { mine: string } | { error: string } | HelperReply;
const EXAMPLES = ["How are my orders doing?", "How much commission do I have?", "How many cartons of hake are left?", "How do I add someone who is not staff?"];

/** The staff assistant: questions about your own orders, commission, stock, delivery and the app. */
export function HelperChat({ ready }: { ready: boolean }) {
  const [said, setSaid] = useState<Said[]>([]);
  const [words, setWords] = useState("");
  const [busy, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (said.length) end.current?.scrollIntoView({ block: "nearest" });
  }, [said]);
  const send = (text: string) => {
    if (!text.trim() || busy) return;
    setWords("");
    setSaid((all) => [...all, { mine: text }]);
    start(async () => {
      const answer = await askHelper(text);
      setSaid((all) => [...all, answer.error ? { error: answer.error } : answer.value!]);
    });
  };
  return (
    <section>
      {!said.length && (
        <div className="flex flex-wrap gap-2 text-sm">
          {EXAMPLES.map((t) => (
            <button key={t} disabled={!ready} onClick={() => send(t)} className="chip !bg-sky text-left disabled:opacity-60">{t}</button>
          ))}
        </div>
      )}
      <div className="mt-4 space-y-3" aria-live="polite">
        {said.map((s, i) =>
          "mine" in s ? (
            <p key={i} className="ml-auto w-fit max-w-[85%] break-words rounded-xl bg-brand px-5 py-3 text-onbrand">{s.mine}</p>
          ) : "error" in s ? (
            <p key={i} className="w-fit max-w-[85%] rounded-xl bg-peach px-5 py-3">{s.error}</p>
          ) : (
            <div key={i} className="w-fit max-w-[92%] rounded-xl bg-sky px-5 py-3">
              <p className="break-words">{s.text}</p>
              {s.links && (
                <ul className="mt-2 space-y-1">
                  {s.links.map((l) => (
                    <li key={l.href}><Link href={l.href} className="underline">{l.label}</Link></li>
                  ))}
                </ul>
              )}
              {s.link && <Link href={s.link} className="mt-1 inline-block font-bold underline">Open it</Link>}
            </div>
          ),
        )}
        {busy && <p className="soft text-sm">Thinking…</p>}
        <div ref={end} />
      </div>
      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send(words);
        }}
      >
        <input value={words} onChange={(e) => setWords(e.target.value)} maxLength={500} disabled={!ready} placeholder="Ask about your orders, commission, stock…" aria-label="Your question" className={`${field} !mt-0 flex-1`} />
        <button disabled={!ready || busy || !words.trim()} className="rounded-full bg-brand px-5 text-sm font-semibold text-onbrand disabled:opacity-60">Ask</button>
      </form>
    </section>
  );
}
