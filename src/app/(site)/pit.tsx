"use client";

import { useEffect, useRef } from "react";
import { calm } from "../burst.ts";
import { Sticker, type Character } from "../stickers.tsx";

// Back row first, so the front row sits on top before the script starts.
const PILE: Character[] = [
  "mackerel", "sack", "croaker", "tomato", "herring", "corn", "onion", "stockfish",
  "hake", "yam", "horse", "pepper", "mackerel", "plantain", "can", "croaker",
];
const PHONE = 10;

type Body = {
  el: HTMLElement; art: HTMLElement; x: number; y: number; vx: number; vy: number; turn: number; spin: number; r: number;
};

/** Stickers that fall, pile up, and can be picked up and thrown. */
export function Pit() {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const pit = box.current!;
    let width = pit.clientWidth;
    let height = pit.clientHeight;
    const bodies: Body[] = [...pit.querySelectorAll<HTMLElement>("[data-sticker]")]
      .filter((el) => el.offsetWidth > 0)
      .map((el) => ({
        el, art: el.firstElementChild as HTMLElement,
        x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2,
        vx: 0, vy: 0, turn: 0, spin: 0, r: el.offsetWidth * 0.46,
      }));
    const still = calm();
    const mouse = { x: width / 2, y: 0 };
    let held: { body: Body; x: number; y: number; moved: number } | null = null;
    let frame = 0;
    let last = 0;
    let left = 0;
    let quiet = 0;
    let woken = 0;
    let visible = true;

    const step = () => {
      for (const b of bodies) {
        if (held?.body === b) {
          b.vx = (held.x - b.x) * 0.3;
          b.vy = (held.y - b.y) * 0.3;
        } else b.vy += 0.42;
        const speed = Math.hypot(b.vx, b.vy);
        if (speed > 32) { b.vx *= 32 / speed; b.vy *= 32 / speed; }
        b.x += b.vx;
        b.y += b.vy;
        b.vx *= 0.996;
        b.turn += b.spin;
        b.spin *= 0.985;
      }
      for (let pass = 0; pass < 5; pass++) {
        for (let i = 0; i < bodies.length; i++) {
          const a = bodies[i];
          for (let j = i + 1; j < bodies.length; j++) {
            const b = bodies[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const reach = a.r + b.r;
            const gap = Math.hypot(dx, dy) || 0.01;
            if (gap >= reach) continue;
            const nx = dx / gap;
            const ny = dy / gap;
            const push = (reach - gap) * 0.4;
            a.x -= nx * push; a.y -= ny * push;
            b.x += nx * push; b.y += ny * push;
            const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
            if (closing < 0) {
              const hit = closing * (closing < -1.5 ? 0.66 : 0.5);
              a.vx += hit * nx; a.vy += hit * ny;
              b.vx -= hit * nx; b.vy -= hit * ny;
              if (closing > -1.2) continue;
              const slip = ((b.vy - a.vy) * nx - (b.vx - a.vx) * ny) * 0.12;
              a.spin += slip; b.spin += slip;
            }
          }
        }
        for (const b of bodies) {
          if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.5; }
          if (b.x > width - b.r) { b.x = width - b.r; b.vx = -Math.abs(b.vx) * 0.5; }
          if (b.y > height - b.r) {
            b.y = height - b.r;
            if (b.vy > 0) b.vy = b.vy > 2 ? -b.vy * 0.42 : 0;
            b.vx *= 0.985;
            b.spin += ((b.vx / b.r) * 57 - b.spin) * 0.1;
          }
        }
      }
      // Leaning on one another wears slow stickers down, so the pile comes to rest.
      for (const b of bodies) {
        if (held?.body !== b && Math.hypot(b.vx, b.vy) < 1.4) { b.vx *= 0.9; b.vy *= 0.9; b.spin *= 0.9; }
      }
    };

    const draw = () => {
      for (const b of bodies) {
        const angle = Math.atan2(mouse.y - b.y, mouse.x - b.x) - (b.turn * Math.PI) / 180;
        b.el.style.transform = `translate(${b.x - b.el.offsetLeft - b.el.offsetWidth / 2}px, ${b.y - b.el.offsetTop - b.el.offsetHeight / 2}px)`;
        b.art.style.transform = `rotate(${b.turn}deg)`;
        b.art.style.setProperty("--lx", `${Math.cos(angle) * 4}px`);
        b.art.style.setProperty("--ly", `${Math.sin(angle) * 4}px`);
      }
    };

    const loop = (now: number) => {
      // A fixed step keeps it the same speed on 60 Hz and 120 Hz screens.
      left = Math.min(left + (now - last) / 8.33, 8);
      last = now;
      const before = bodies.map((b) => [b.x, b.y, b.turn]);
      const stepped = left >= 1;
      for (; left >= 1; left--) step();
      draw();
      const moving = held ||
        bodies.some((b, i) => Math.hypot(b.x - before[i][0], b.y - before[i][1]) > 0.5 || Math.abs(b.turn - before[i][2]) > 0.5);
      if (stepped) quiet = moving ? 0 : quiet + 1;
      // A crowded narrow screen can tremble for ever, so nothing moves on its own past 7 seconds.
      frame = visible && quiet < 20 && (held || now - woken < 7000) ? requestAnimationFrame(loop) : 0;
    };
    const wake = () => {
      quiet = 0;
      woken = performance.now();
      if (!frame && visible && !still) {
        last = performance.now();
        frame = requestAnimationFrame(loop);
      }
    };

    const place = (e: PointerEvent) => {
      const at = pit.getBoundingClientRect();
      return { x: e.clientX - at.left, y: e.clientY - at.top };
    };
    const down = (e: PointerEvent) => {
      const body = bodies.find((b) => b.el.contains(e.target as Node));
      if (!body || still || e.button) return;
      held = { body, ...place(e), moved: 0 };
      body.el.setPointerCapture(e.pointerId);
      body.el.style.zIndex = "5";
      wake();
    };
    const move = (e: PointerEvent) => {
      const at = place(e);
      if (held) {
        held.moved += Math.hypot(at.x - held.x, at.y - held.y);
        Object.assign(held, at);
      }
      if (still) return;
      Object.assign(mouse, at);
      if (!frame && visible) requestAnimationFrame(draw);
    };
    const up = () => {
      if (!held) return;
      const { body, moved } = held;
      if (moved < 8) {
        body.vy = -17;
        body.vx = (Math.random() - 0.5) * 10;
        body.spin = (Math.random() - 0.5) * 16;
      }
      body.el.style.zIndex = "";
      held = null;
      wake();
    };

    pit.addEventListener("pointerdown", down);
    addEventListener("pointermove", move, { passive: true });
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
    const seen = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); });
    seen.observe(pit);
    const size = new ResizeObserver(() => { width = pit.clientWidth; height = pit.clientHeight; wake(); });
    size.observe(pit);

    if (still) {
      for (let i = 0; i < 900; i++) step();
      draw();
    } else {
      // They start at rest in the page, then all jump.
      bodies.forEach((b, i) => {
        b.vy = -5 - ((i * 7) % 5);
        b.vx = ((i * 5) % 9) - 4;
        b.spin = ((i * 3) % 7) - 3;
      });
      wake();
    }
    return () => {
      cancelAnimationFrame(frame);
      pit.removeEventListener("pointerdown", down);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      seen.disconnect();
      size.disconnect();
    };
  }, []);

  return (
    <div ref={box} className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {PILE.map((name, i) => {
        const half = PILE.length / 2;
        return (
          <div
            key={i}
            data-sticker
            className={`pit-sticker ${i >= PHONE ? "max-md:hidden" : ""}`}
            style={{ "--at": `${((i % half) / half) * 88 + (i >= half ? 5 : 0)}%`, "--row": i >= half ? 1 : 0, "--at-phone": `${(i % 5) * 19}%`, "--row-phone": i >= 5 ? 1 : 0, "--size": [1, 0.86, 1.06, 0.92][i % 4] } as React.CSSProperties}
          >
            <div>
              <Sticker name={name} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
