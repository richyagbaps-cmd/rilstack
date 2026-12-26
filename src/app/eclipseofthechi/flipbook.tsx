"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BOOK, CHAPTER_WORDS, PARTS, pageSrc, partOf } from "./chapters.ts";

const TOTAL = BOOK.pages;
const RATIO = 595.3 / 841.9; // width ÷ height of one page
const TURN_MS = 620;
const SAVE_KEY = "eclipse-of-the-chi:page";

type Turn = { dir: 1 | -1; to: number; go: boolean };

const clamp = (n: number) => Math.min(TOTAL, Math.max(1, Math.round(n) || 1));
const spreadOf = (p: number) => Math.floor(p / 2); // spread 0 is the cover alone on the right
const leftOf = (k: number) => (k > 0 && 2 * k <= TOTAL ? 2 * k : 0);
const rightOf = (k: number) => (2 * k + 1 <= TOTAL ? 2 * k + 1 : 0);

function Face({ n, priority = false }: { n: number; priority?: boolean }) {
  if (!n) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={pageSrc(n)}
      alt={`Page ${n}`}
      draggable={false}
      decoding="async"
      loading={priority ? "eager" : "lazy"}
      className="block h-full w-full select-none bg-[#f7f0e1] object-cover"
    />
  );
}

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

  // Size the book to the space it has.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const onFull = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFull);
    return () => {
      ro.disconnect();
      document.removeEventListener("fullscreenchange", onFull);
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
    for (let n = page - 2; n <= page + 4; n++) if (n >= 1 && n <= TOTAL) new Image().src = pageSrc(n);
  }, [page]);

  const two = box.w >= 760 && box.w / Math.max(box.h, 1) > RATIO * 1.45;
  const ph = Math.max(0, Math.floor(Math.min(box.h, two ? box.w / (2 * RATIO) : box.w / RATIO)));
  const pw = Math.floor(ph * RATIO);

  const k = spreadOf(page);
  const canPrev = two ? k > 0 : page > 1;
  const canNext = two ? leftOf(k + 1) > 0 : page < TOTAL;

  const go = useCallback(
    (dir: 1 | -1) => {
      if (turn) return;
      if (dir === 1 && !canNext) return;
      if (dir === -1 && !canPrev) return;
      const to = two ? (dir === 1 ? 2 * (k + 1) : Math.max(1, 2 * (k - 1))) : page + dir;
      if (still) return setPage(to);
      setTurn({ dir, to, go: false });
    },
    [turn, canNext, canPrev, two, k, page, still],
  );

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

  // What lies underneath, and what the turning leaf carries.
  const tk = turn ? spreadOf(turn.to) : k;
  let under: [number, number];
  let leaf: { front: number; back: number; side: "left" | "right" } | null = null;
  if (two) {
    if (!turn) under = [leftOf(k), rightOf(k)];
    else if (turn.dir === 1) {
      under = [leftOf(k), rightOf(tk)];
      leaf = { front: rightOf(k), back: leftOf(tk), side: "right" };
    } else {
      under = [leftOf(tk), rightOf(k)];
      leaf = { front: leftOf(k), back: rightOf(tk), side: "left" };
    }
  } else {
    under = [0, turn && turn.dir === 1 ? turn.to : page];
    if (turn) leaf = { front: turn.dir === 1 ? page : turn.to, back: -1, side: "right" };
  }

  // Centre the cover and the last page when they stand alone.
  const shownK = two ? tk : 0;
  const shift = !two ? 0 : !leftOf(shownK) ? -pw / 2 : !rightOf(shownK) ? pw / 2 : 0;

  let leafTurn = "rotateY(0deg)";
  if (leaf && turn) {
    if (two) leafTurn = turn.go ? `rotateY(${turn.dir === 1 ? -180 : 180}deg)` : "rotateY(0deg)";
    else if (turn.dir === 1) leafTurn = turn.go ? "rotateY(-180deg)" : "rotateY(0deg)";
    else leafTurn = turn.go ? "rotateY(0deg)" : "rotateY(-180deg)";
  }

  const shownPages = two ? [leftOf(k), rightOf(k)].filter(Boolean) : [page];
  const label = shownPages.length === 2 ? `${shownPages[0]}–${shownPages[1]}` : String(shownPages[0]);
  const part = partOf(page);
  const chapterNo = PARTS.filter((p) => p.igbo).indexOf(part);

  const bookW = two ? pw * 2 : pw;
  const ease = "cubic-bezier(.45,.05,.25,1)";
  const faceShadow = "0 18px 40px rgba(0,0,0,.55)";
  const btn =
    "grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-30 disabled:hover:bg-white/10";

  return (
    <>
      <section ref={reader} aria-label="Book reader" className="flex h-[100svh] min-h-[520px] flex-col bg-black text-white">
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 px-4 sm:px-6">
          <div className="min-w-0">
            <h1 className="truncate font-serif text-[1.0625rem] font-semibold tracking-wide sm:text-lg">{BOOK.title}</h1>
            <p className="truncate text-xs text-white/55">
              {BOOK.subtitle} · {BOOK.author}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a href="#contents" className="hidden rounded-full px-3 py-1.5 text-sm text-white/75 hover:bg-white/10 hover:text-white sm:block">
              Contents
            </a>
            <button type="button" onClick={toggleFull} className={btn} aria-label={full ? "Leave full screen" : "Full screen"} title={full ? "Leave full screen" : "Full screen"}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                {full ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
              </svg>
            </button>
          </div>
        </header>

        <div
          ref={stage}
          className="relative mx-3 flex-1 overflow-hidden sm:mx-6"
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          {pw > 0 && (
            <div
              className="absolute left-1/2 top-1/2"
              style={{
                width: bookW,
                height: ph,
                transform: `translate(calc(-50% + ${shift}px), -50%)`,
                transition: still ? undefined : `transform ${TURN_MS}ms ${ease}`,
                perspective: two ? pw * 4 : pw * 3,
              }}
            >
              {two && under[0] > 0 && (
                <div className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: pw, boxShadow: faceShadow }}>
                  <Face n={under[0]} priority />
                </div>
              )}
              {under[1] > 0 && (
                <div className="absolute inset-y-0 overflow-hidden" style={{ left: two ? pw : 0, width: pw, boxShadow: faceShadow }}>
                  <Face n={under[1]} priority />
                </div>
              )}
              {two && under[0] > 0 && under[1] > 0 && (
                <div aria-hidden className="pointer-events-none absolute inset-y-0 z-[1] w-px bg-black/25" style={{ left: pw }} />
              )}

              {leaf && (
                <div
                  aria-hidden
                  className="absolute inset-y-0 z-10"
                  style={{
                    left: two && leaf.side === "right" ? pw : 0,
                    width: pw,
                    transformStyle: "preserve-3d",
                    transformOrigin: leaf.side === "right" ? "left center" : "right center",
                    transform: leafTurn,
                    transition: turn?.go ? `transform ${TURN_MS}ms ${ease}` : "none",
                  }}
                >
                  <div className="absolute inset-0 overflow-hidden" style={{ backfaceVisibility: "hidden", boxShadow: faceShadow }}>
                    <Face n={leaf.front} priority />
                  </div>
                  <div
                    className="absolute inset-0 overflow-hidden bg-[#efe6d3]"
                    style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)", boxShadow: faceShadow }}
                  >
                    {leaf.back > 0 && <Face n={leaf.back} priority />}
                  </div>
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
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <button type="button" onClick={() => go(-1)} disabled={!canPrev || !!turn} className={btn} aria-label="Previous page">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M15 5l-7 7 7 7" />
              </svg>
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
                  Page {label} of {TOTAL}
                </span>
              </p>
            </div>
            <button type="button" onClick={() => go(1)} disabled={!canNext || !!turn} className={btn} aria-label="Next page">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>
      </section>

      <section id="contents" className="bg-[#0d0d0f] text-white">
        <div className="mx-auto max-w-3xl px-5 py-16 sm:py-20">
          <h2 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">Contents</h2>
          <p className="mt-3 text-white/60">Tap a chapter to open the book there.</p>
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
