"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Chat } from "./(portal)/finance/assistant/assistant.tsx";
import { HelperChat } from "./helper-chat.tsx";

/** The assistant, one tap away on every staff page. */
export function AskAi({ ready, offline, books }: { ready: boolean; offline: boolean; books: boolean }) {
  const [mode, setMode] = useState<"books" | "work">(books ? "books" : "work");
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  if (path.startsWith("/staff/finance/assistant")) return null;
  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-24 right-4 z-30 flex items-center gap-2 rounded-full bg-accent px-5 py-3 text-sm font-semibold text-white shadow-[0_0_0_2px_rgba(0,0,0,0.6)] hover:bg-[color:var(--accent-hover,#4dabff)] lg:bottom-6 lg:right-6 print:hidden"
          aria-label="Ask the assistant"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
            <path d="M12 3 L13.8 8.6 L19.5 10.5 L13.8 12.4 L12 18 L10.2 12.4 L4.5 10.5 L10.2 8.6Z" />
          </svg>
          Ask AI
        </button>
      )}
      {open && (
        <div className="fixed inset-0 z-40 print:hidden" role="dialog" aria-modal="true" aria-label="Assistant">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[88vh] flex-col rounded-t-[20px] border border-white/10 bg-canvas sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[28rem] sm:rounded-none sm:rounded-l-[20px]">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
              <div>
                <p className="font-semibold">Assistant</p>
                <p className="soft text-xs">
                  {mode === "work" ? "Your orders, commission, stock, delivery and how to use the app." : offline ? "Runs on this computer." : "Answers from your books. Nothing is recorded until you press Record."}
                </p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="chip" aria-label="Close">Close</button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {!ready && <p className="mb-3 text-sm font-semibold">The AI is not available right now. Try again in a minute.</p>}
              {books && (
                <div className="mb-4 flex gap-2 text-sm" role="tablist">
                  <button type="button" role="tab" aria-selected={mode === "work"} onClick={() => setMode("work")} className={`chip ${mode === "work" ? "!bg-brand !text-onbrand" : ""}`}>Orders and stock</button>
                  <button type="button" role="tab" aria-selected={mode === "books"} onClick={() => setMode("books")} className={`chip ${mode === "books" ? "!bg-brand !text-onbrand" : ""}`}>The books</button>
                </div>
              )}
              {mode === "work" ? <HelperChat ready={ready} /> : (
                <>
                  <Chat ready={ready} />
                  <Link href="/staff/finance/assistant" className="link mt-4 inline-block text-sm">Open the full assistant, with bank statements ›</Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
