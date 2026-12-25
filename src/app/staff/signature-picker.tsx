"use client";

import { useState } from "react";
import { SIGN_INK } from "../../lib/stamp.ts";

const INK = [0x12, 0x1c, 0x46];

/** Otsu's method: the grey level that best splits the ink from the paper. */
function splitAt(hist: number[], total: number) {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let [back, backSum, best, at] = [0, 0, 0, 128];
  for (let t = 0; t < 256; t++) {
    back += hist[t];
    if (!back || back === total) continue;
    backSum += t * hist[t];
    const fore = total - back;
    const between = back * fore * (backSum / back - (sum - backSum) / fore) ** 2;
    if (between > best) [best, at] = [between, t];
  }
  return at;
}

/** Turns a photo of a signature on paper into dark blue ink on a clear background, cropped close. */
function clean(img: HTMLImageElement): string | null {
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [w, h];
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  const grey = new Uint8Array(w * h);
  const hist = new Array(256).fill(0);
  for (let i = 0; i < w * h; i++) {
    const g = Math.round(0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]);
    grey[i] = g;
    hist[g]++;
  }
  const t = splitAt(hist, w * h);
  let darkest = 255;
  for (let i = 0; i < grey.length; i++) if (grey[i] < darkest) darkest = grey[i];
  const range = Math.max(12, t - darkest);
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let i = 0; i < w * h; i++) {
    const a = Math.min(1, Math.max(0, ((t - grey[i]) / range) * 1.8));
    [px[i * 4], px[i * 4 + 1], px[i * 4 + 2], px[i * 4 + 3]] = [INK[0], INK[1], INK[2], Math.round(a * 255)];
    if (a > 0.15) {
      const [x, y] = [i % w, Math.floor(i / w)];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  if (x1 < 0) return null;
  ctx.putImageData(data, 0, 0);
  const pad = 6;
  [x0, y0, x1, y1] = [Math.max(0, x0 - pad), Math.max(0, y0 - pad), Math.min(w - 1, x1 + pad), Math.min(h - 1, y1 + pad)];
  const [cw, ch] = [x1 - x0 + 1, y1 - y0 + 1];
  const out = document.createElement("canvas");
  const k = Math.min(240 / ch, 900 / cw);
  [out.width, out.height] = [Math.round(cw * k), Math.round(ch * k)];
  const o = out.getContext("2d")!;
  o.imageSmoothingQuality = "high";
  o.drawImage(canvas, x0, y0, cw, ch, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

/** Pick a photo of the signature; it is cleaned up here, on this device, before anything is sent. */
export function SignaturePicker() {
  const [picture, setPicture] = useState("");
  const [problem, setProblem] = useState("");
  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium">
        Photo of the signature
        <input
          type="file"
          accept="image/*"
          className="mt-1 block w-full text-sm"
          onChange={(event) => {
            const file = event.target.files?.[0];
            setPicture("");
            setProblem("");
            if (!file) return;
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
              const done = clean(img);
              URL.revokeObjectURL(url);
              if (done) setPicture(done);
              else setProblem("No signature found in that photo. Sign in dark ink on plain white paper and try again.");
            };
            img.onerror = () => setProblem("That file could not be opened as a picture.");
            img.src = url;
          }}
        />
        <span className="mt-1 block text-xs text-ink/60">Sign in dark ink on plain white paper, then take a close, straight photo in good light.</span>
      </label>
      <input type="hidden" name="picture" value={picture} />
      {problem && <p className="text-sm text-danger">{problem}</p>}
      {picture && (
        <div className="rounded-lg bg-white p-4 ring-1 ring-line">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-black/60">How it will look</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={picture} alt="Cleaned-up signature" className="max-h-24 w-auto" style={{ color: SIGN_INK }} />
        </div>
      )}
    </div>
  );
}
