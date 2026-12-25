import { COMPANY } from "../app/company.ts";

// The round company stamp, worked out once so the PDF and the screen draw the same thing.
// Everything is in a 200 by 200 box with its centre at 100, 100.

export const STAMP_INK = "#1f4fa8";
export const SIGN_INK = "#121c46";

export type Letter = { ch: string; x: number; y: number; angle: number; size: number };

/** Letters around a ring: across the top reading clockwise, or across the bottom reading left to right. */
function ring(text: string, radius: number, span: number, size: number, top: boolean): Letter[] {
  const step = text.length > 1 ? span / (text.length - 1) : 0;
  return [...text].flatMap((ch, i) => {
    if (ch === " ") return [];
    const offset = -span / 2 + i * step;
    return top
      ? [{ ch, x: 100, y: 100 - radius, angle: offset, size }]
      : [{ ch, x: 100, y: 100 + radius, angle: -offset, size }];
  });
}

export const STAMP_RINGS = [
  { r: 95, width: 3.5 },
  { r: 89, width: 1.2 },
  { r: 60, width: 1.2 },
];

export function stampLetters(): Letter[] {
  return [
    ...ring(COMPANY.name.toUpperCase(), 70, 186, 13.5, true),
    ...ring(`RC ${COMPANY.rc} • LAGOS`, 82, 104, 12.5, false),
  ];
}

/** The lines in the middle of the stamp, top to bottom, with their baselines. */
export const stampMiddle = (date: string) => [
  { text: "APPROVED", y: 88, size: 11 },
  { text: date, y: 108, size: 15 },
  { text: "DIRECTOR", y: 124, size: 9 },
];

export const stampDate = (date: string | Date) =>
  new Date(date)
    .toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" })
    .toUpperCase();
