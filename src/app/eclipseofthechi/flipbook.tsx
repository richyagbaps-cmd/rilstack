"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BOOK, CHAPTER_WORDS, PARTS, pageSrc, partOf } from "./chapters.ts";
import { niceVoiceName, pieces, useVoices, voiceScore } from "./voice.ts";

const TOTAL = BOOK.pages;
const RATIO = 595.3 / 841.9; // width ÷ height of one page
const TURN_MS = 620;
const SAVE_KEY = "eclipse-of-the-chi:page";
const VOICE_KEY = "eclipse-of-the-chi:voice";
const RATE_KEY = "eclipse-of-the-chi:rate";

type Turn = { dir: 1 | -1; to: number; go: boolean };

const clamp = (n: number) => Math.min(TOTAL, Math.max(1, Math.round(n) || 1));

function Face({ n }: { n: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={pageSrc(n)}
      alt={`Page ${n}`}
      draggable={false}
      decoding="async"
      className="block h-full w-full select-none bg-[#f7f0e1] object-cover"
    />
  );
}

function Icon({ d, size = 18, width = 2.2 }: { d: string; size?: number; width?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

const SPEAKER = "M4 9v6h4l5 4V5L8 9H4zM16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12";

export function Flipbook() {
  const [page, setPage] = useState(1);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [still, setStill] = useState(false); // reduced motion
  const [full, setFull] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const reader = useRef<HTMLElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const ready = useRef(false);

  // Reading aloud
  const { voices, supported } = useVoices();
  const [listen, setListen] = useState(false); // the listening bar is open
  const [reading, setReading] = useState(false); // the voice is speaking
  const [texts, setTexts] = useState<string[] | null>(null);
  const [voiceName, setVoiceName] = useState("");
  const [rate, setRate] = useState(0.95);
  const resumeAt = useRef({ page: 0, piece: 0 });
  const goRef = useRef<(dir: 1 | -1) => void>(() => {});

  // Size the page to the space it has.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const onFull = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFull);
    try {
      setVoiceName(localStorage.getItem(VOICE_KEY) ?? "");
      const r = Number(localStorage.getItem(RATE_KEY));
      if (r >= 0.6 && r <= 1.4) setRate(r);
    } catch {}
    return () => {
      ro.disconnect();
      document.removeEventListener("fullscreenchange", onFull);
      if ("speechSynthesis" in window) speechSynthesis.cancel();
    };
  }, []);

  // Open where the link says, or where the reader stopped last time.
  useEffect(() => {
    const fromHash = /p=(\d+)/.exec(window.location.hash)?.[1];
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(SAVE_KEY);
    } catch {}
    const start = fromHash ?? saved;
    if (start) setPage(clamp(Number(start)));
    ready.current = true;
  }, []);

  useEffect(() => {
    if (!ready.current) return;
    history.replaceState(null, "", page > 1 ? `#p=${page}` : window.location.pathname);
    try {
      localStorage.setItem(SAVE_KEY, String(page));
    } catch {}
    for (let n = page - 1; n <= page + 3; n++) if (n >= 1 && n <= TOTAL) new Image().src = pageSrc(n);
  }, [page]);

  const ph = Math.max(0, Math.floor(Math.min(box.h, box.w / RATIO)));
  const pw = Math.floor(ph * RATIO);
  const canPrev = page > 1;
  const canNext = page < TOTAL;

  const go = useCallback(
    (dir: 1 | -1) => {
      if (turn) return;
      if (dir === 1 && !canNext) return;
      if (dir === -1 && !canPrev) return;
      if (still) return setPage(page + dir);
      setTurn({ dir, to: page + dir, go: false });
    },
    [turn, canNext, canPrev, page, still],
  );
  goRef.current = go;

  const jump = useCallback(
    (n: number) => {
      if (turn) return;
      setPage(clamp(n));
    },
    [turn],
  );

  // Run a page turn: start the leaf flat, let it swing, then settle on the new page.
  useEffect(() => {
    if (!turn || turn.go) return;
    let a = 0;
    let b = 0;
    a = requestAnimationFrame(() => {
      b = requestAnimationFrame(() => setTurn((t) => (t ? { ...t, go: true } : t)));
    });
    const done = setTimeout(() => {
      setPage(turn.to);
      setTurn(null);
    }, TURN_MS + 40);
    return () => {
      cancelAnimationFrame(a);
      cancelAnimationFrame(b);
      clearTimeout(done);
    };
    // Only when a new turn begins.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn?.to, turn?.dir]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, select, textarea")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") go(1);
      else if (e.key === "ArrowLeft" || e.key === "PageUp") go(-1);
      else if (e.key === "Home") jump(1);
      else if (e.key === "End") jump(TOTAL);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, jump]);

  // The voice to use: the reader's own pick, else the best one the device has.
  const voice = voices.find((v) => v.name === voiceName) ?? voices[0] ?? null;

  // Read the page aloud, piece by piece, and turn the page at the end of it.
  useEffect(() => {
    if (!reading || turn || !texts) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    let alive = true;
    const list = pieces(texts[page - 1] ?? "");
    let i = resumeAt.current.page === page ? resumeAt.current.piece : 0;
    const next = () => {
      if (!alive) return;
      if (i >= list.length) {
        resumeAt.current = { page: 0, piece: 0 };
        if (page < TOTAL) goRef.current(1);
        else setReading(false);
        return;
      }
      resumeAt.current = { page, piece: i };
      const u = new SpeechSynthesisUtterance(list[i++]);
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? "en-NG";
      u.rate = rate;
      u.onend = next;
      u.onerror = (e) => {
        if (alive && e.error !== "interrupted" && e.error !== "canceled") next();
      };
      synth.speak(u);
    };
    const t = setTimeout(next, 300);
    return () => {
      alive = false;
      clearTimeout(t);
      synth.cancel();
    };
  }, [reading, turn, texts, page, voice, rate]);

  // Keep the screen awake while the book is being read aloud.
  useEffect(() => {
    if (!reading || !("wakeLock" in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    navigator.wakeLock.request("screen").then((l) => (lock = l), () => {});
    return () => {
      lock?.release().catch(() => {});
    };
  }, [reading]);

  const startReading = async () => {
    setListen(true);
    if (!texts) {
      try {
        const r = await fetch(`${BOOK.folder}/text.json`);
        setTexts(await r.json());
      } catch {
        return;
      }
    }
    setReading(true);
  };
  const stopReading = () => {
    setReading(false);
    window.speechSynthesis?.cancel();
  };

  const onTouchStart = (e: React.TouchEvent) => {
    touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const t = touch.current;
    touch.current = null;
    if (!t || (window.visualViewport?.scale ?? 1) > 1.02) return; // zoomed in: let the finger pan
    const dx = e.changedTouches[0].clientX - t.x;
    const dy = e.changedTouches[0].clientY - t.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) go(dx < 0 ? 1 : -1);
  };

  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else reader.current?.requestFullscreen?.().catch(() => {});
  };

  // Forward: the next page waits underneath while this one swings over to the left.
  // Back: the earlier page swings in from the left over this one.
  const under = turn && turn.dir === 1 ? turn.to : page;
  const leafPage = turn ? (turn.dir === 1 ? page : turn.to) : 0;
  let leafTurn = "rotateY(0deg)";
  if (turn) {
    if (turn.dir === 1) leafTurn = turn.go ? "rotateY(-180deg)" : "rotateY(0deg)";
    else leafTurn = turn.go ? "rotateY(0deg)" : "rotateY(-180deg)";
  }

  const part = partOf(page);
  const chapterNo = PARTS.filter((p) => p.igbo).indexOf(part);
  const ease = "cubic-bezier(.45,.05,.25,1)";
  const faceShadow = "0 18px 40px rgba(0,0,0,.55)";
  const btn =
    "grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-30 disabled:hover:bg-white/10";
  const field = "h-9 min-w-0 rounded-full bg-white/10 px-3 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-[#2997ff] [&>option]:text-black";

  return (
    <>
      <section ref={reader} aria-label="Book reader" className="flex h-[100svh] min-h-[540px] flex-col bg-black text-white">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 px-4 sm:px-6">
          <div className="min-w-0">
            <h1 className="truncate font-serif text-[1.0625rem] font-semibold tracking-wide sm:text-lg">{BOOK.title}</h1>
            <p className="truncate text-xs text-white/55">
              {BOOK.subtitle} · {BOOK.author}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <a href="#contents" className="hidden rounded-full px-3 py-1.5 text-sm text-white/75 hover:bg-white/10 hover:text-white sm:block">
              Contents
            </a>
            {supported && (
              <button
                type="button"
                onClick={() => (reading ? stopReading() : startReading())}
                aria-pressed={reading}
                className="flex h-10 items-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-black transition hover:bg-white/85"
              >
                {reading ? <Icon d="M7 5h3v14H7zM14 5h3v14h-3z" size={16} width={2} /> : <Icon d={SPEAKER} size={17} width={2} />}
                {reading ? "Pause" : "Listen"}
              </button>
            )}
            <button type="button" onClick={toggleFull} className={btn} aria-label={full ? "Leave full screen" : "Full screen"} title={full ? "Leave full screen" : "Full screen"}>
              <Icon size={18} width={2} d={full ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"} />
            </button>
          </div>
        </header>

        <div ref={stage} className="relative mx-3 flex-1 overflow-hidden sm:mx-6" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          {pw > 0 && (
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ width: pw, height: ph, perspective: pw * 3 }}>
              <div className="absolute inset-0 overflow-hidden" style={{ boxShadow: faceShadow }}>
                <Face n={under} />
              </div>

              {turn && (
                <div
                  aria-hidden
                  className="absolute inset-0 z-10"
                  style={{
                    transformStyle: "preserve-3d",
                    transformOrigin: "left center",
                    transform: leafTurn,
                    transition: turn.go ? `transform ${TURN_MS}ms ${ease}` : "none",
                  }}
                >
                  <div className="absolute inset-0 overflow-hidden" style={{ backfaceVisibility: "hidden", boxShadow: faceShadow }}>
                    <Face n={leafPage} />
                  </div>
                  <div className="absolute inset-0 bg-[#efe6d3]" style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)", boxShadow: faceShadow }} />
                </div>
              )}

              <button
                type="button"
                onClick={() => go(-1)}
                disabled={!canPrev}
                aria-label="Previous page"
                className="absolute inset-y-0 left-0 z-20 w-1/2 cursor-w-resize disabled:cursor-default"
              />
              <button
                type="button"
                onClick={() => go(1)}
                disabled={!canNext}
                aria-label="Next page"
                className="absolute inset-y-0 right-0 z-20 w-1/2 cursor-e-resize disabled:cursor-default"
              />
            </div>
          )}
        </div>

        <div className="shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
          {listen && supported && (
            <div className="mx-auto mb-3 flex max-w-3xl flex-wrap items-center gap-2 rounded-[18px] bg-[#1c1c1e] p-2 pl-4 text-sm">
              <span className="mr-auto flex items-center gap-2 text-white/75">
                <span className={`h-2 w-2 rounded-full ${reading ? "animate-pulse bg-[#2997ff]" : "bg-white/30"}`} aria-hidden />
                {!texts ? "Getting the words ready…" : reading ? `Reading page ${page} aloud` : `Paused on page ${page}`}
              </span>
              <label className="sr-only" htmlFor="voice">
                Voice
              </label>
              <select
                id="voice"
                value={voice?.name ?? ""}
                onChange={(e) => {
                  setVoiceName(e.target.value);
                  try {
                    localStorage.setItem(VOICE_KEY, e.target.value);
                  } catch {}
                }}
                className={`${field} max-w-[14rem]`}
              >
                {voices.length === 0 && <option value="">Device voice</option>}
                {voices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {niceVoiceName(v)}
                  </option>
                ))}
              </select>
              <label className="sr-only" htmlFor="rate">
                Speed
              </label>
              <select
                id="rate"
                value={rate}
                onChange={(e) => {
                  const r = Number(e.target.value);
                  setRate(r);
                  try {
                    localStorage.setItem(RATE_KEY, String(r));
                  } catch {}
                }}
                className={field}
              >
                {[0.8, 0.9, 0.95, 1, 1.1, 1.25].map((r) => (
                  <option key={r} value={r}>
                    {r === 0.95 ? "Normal" : `${r}×`}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  stopReading();
                  setListen(false);
                  resumeAt.current = { page: 0, piece: 0 };
                }}
                className="grid h-9 w-9 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
                aria-label="Close the listening bar"
              >
                <Icon d="M6 6l12 12M18 6L6 18" size={16} />
              </button>
              {voice && voiceScore(voice) < 90 && (
                <p className="w-full pb-1 pr-2 text-xs text-white/50">
                  This device has no Nigerian voice. For a Nigerian woman’s voice, open this page in Microsoft Edge on a computer, or on an Android
                  phone with English (Nigeria) added to its text-to-speech voices.
                </p>
              )}
            </div>
          )}
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <button type="button" onClick={() => go(-1)} disabled={!canPrev || !!turn} className={btn} aria-label="Previous page">
              <Icon d="M15 5l-7 7 7 7" />
            </button>
            <div className="min-w-0 flex-1">
              <input
                type="range"
                min={1}
                max={TOTAL}
                value={turn ? turn.to : page}
                onChange={(e) => jump(Number(e.target.value))}
                aria-label="Go to page"
                className="w-full accent-[#2997ff]"
              />
              <p className="mt-0.5 flex justify-between gap-3 text-xs text-white/60">
                <span className="truncate">
                  {chapterNo >= 0 ? `Chapter ${CHAPTER_WORDS[chapterNo]} · ` : ""}
                  {part.title}
                </span>
                <span className="shrink-0 tabular-nums">
                  Page {page} of {TOTAL}
                </span>
              </p>
            </div>
            <button type="button" onClick={() => go(1)} disabled={!canNext || !!turn} className={btn} aria-label="Next page">
              <Icon d="M9 5l7 7-7 7" />
            </button>
          </div>
        </div>
      </section>

      <section id="contents" className="bg-[#0d0d0f] text-white">
        <div className="mx-auto max-w-3xl px-5 py-16 sm:py-20">
          <h2 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">Contents</h2>
          <p className="mt-3 text-white/60">Tap a chapter to open the book there. Tap Listen at the top to hear it read aloud.</p>
          <ol className="mt-10 divide-y divide-white/10">
            {PARTS.filter((p) => p.page >= 6).map((p) => {
              const n = PARTS.filter((x) => x.igbo).indexOf(p);
              return (
                <li key={p.page}>
                  <button
                    type="button"
                    onClick={() => {
                      jump(p.page);
                      reader.current?.scrollIntoView({ behavior: still ? "auto" : "smooth" });
                    }}
                    className="group flex w-full items-baseline gap-4 py-5 text-left"
                  >
                    <span className="w-24 shrink-0 text-xs uppercase tracking-[0.14em] text-white/45">
                      {n >= 0 ? `Chapter ${CHAPTER_WORDS[n]}` : p.page === 6 ? "Map" : "Glossary"}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-serif text-lg font-semibold group-hover:text-[#2997ff] sm:text-xl">{p.title}</span>
                      {p.igbo && <span className="mt-0.5 block text-sm italic text-white/50">{p.igbo}</span>}
                      {p.about && <span className="mt-2 block text-sm leading-relaxed text-white/65">{p.about}</span>}
                    </span>
                    <span className="shrink-0 text-sm tabular-nums text-white/45">{p.page}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="mt-14 text-xs leading-relaxed text-white/40">
            © 2026 {BOOK.author}. All rights reserved. No part of this book may be reproduced, stored or transmitted in any form without the
            prior written permission of the author, except for brief quotations in reviews. This is a work of fiction.
          </p>
        </div>
      </section>
    </>
  );
}
