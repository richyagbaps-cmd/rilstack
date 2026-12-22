import qrcode from "qrcode-generator";

/** The squares of a QR code: true is dark. */
export function qrModules(text: string): boolean[][] {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/** A QR code as an SVG path, for pages. */
export function qrPath(text: string) {
  const m = qrModules(text);
  let d = "";
  m.forEach((row, r) => row.forEach((dark, c) => { if (dark) d += `M${c} ${r}h1v1h-1z`; }));
  return { d, size: m.length };
}

/** Where a waybill's code leads. The key stops anyone guessing other waybills. */
export const scanLink = (documentId: string, hash: string) =>
  `${process.env.SITE_URL ?? "https://rilstack.xyz"}/delivery/${documentId}?k=${hash.slice(0, 16)}`;
