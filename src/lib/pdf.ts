import path from "node:path";
import { qrModules } from "./qr.ts";
import PDFDocument from "pdfkit";
import { COMPANY } from "../app/company.ts";
import type { Report } from "./finance.ts";
import type { Sheet } from "./sheets.ts";
import { naira, when } from "./rules.ts";
import { SIGN_INK, STAMP_INK, STAMP_RINGS, stampLetters, stampMiddle } from "./stamp.ts";

export type Block =
  | { kind: "facts"; rows: [string, string][] }
  | { kind: "table"; heading?: string; report: Pick<Report, "columns" | "rows" | "totals"> }
  | { kind: "text"; text: string; strong?: boolean; warn?: boolean }
  /** Who signed, what they signed and how. */
  | { kind: "seal"; lines: string[] }
  | { kind: "page"; title: string }
  /** A whole invoice or waybill, with its own letterhead, on a fresh page. */
  | { kind: "sheet"; sheet: Sheet };

const font = (weight: "Regular" | "Bold") => path.join(process.cwd(), "assets", `NotoSans-${weight}.ttf`);
const INK = "#2b0f3a";
const ACCENT = "#6a35b5";
const MUTED = "#5d4a69";
const PALE = "#f1eff4";
const LINE = "#d9d4e0";
const LOGO = () => path.join(process.cwd(), "public", "images", "rick-investments-logo.png");
const MARGIN = 36;

/** A clean page with the company's name on it, from anything the app can show. */
export function makePdf({ title, about = [], blocks, by, bare = false, hand = null }: { title: string; about?: string[]; blocks: Block[]; by: string; bare?: boolean; hand?: Buffer | null }): Promise<Buffer> {
  const widest = Math.max(0, ...blocks.map((b) => (b.kind === "table" ? b.report.columns.length : 0)));
  const doc = new PDFDocument({
    size: widest > 14 ? "A3" : "A4", layout: widest > 6 ? "landscape" : "portrait", margin: MARGIN, bufferPages: true, font: font("Regular"),
    info: { Title: title, Author: COMPANY.name },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.registerFont("plain", font("Regular"));
  doc.registerFont("bold", font("Bold"));
  const width = doc.page.width - 2 * MARGIN;
  const bottom = () => doc.page.height - MARGIN - 22;
  const room = (height: number) => {
    if (doc.y + height > bottom()) doc.addPage();
  };
  const write = (text: string, size: number, weight: "plain" | "bold" = "plain", colour = INK) =>
    doc.font(weight).fontSize(size).fillColor(colour).text(text, MARGIN, doc.y, { width });

  const head = (name: string, notes: string[]) => {
    const top = doc.y;
    doc.image(LOGO(), MARGIN, top, { height: 46 });
    const left = MARGIN + 58;
    doc.font("bold").fontSize(12).fillColor(INK).text(COMPANY.name, left, top, { width: width - 58 });
    doc.font("plain").fontSize(8).text(`RC ${COMPANY.rc}. ${COMPANY.address}`, left, doc.y, { width: width - 58 });
    doc.text(`${COMPANY.phone}, ${COMPANY.email}`, left, doc.y, { width: width - 58 });
    doc.y = Math.max(doc.y, top + 46) + 8;
    doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + width, doc.y).lineWidth(1).strokeColor(INK).stroke();
    doc.y += 12;
    write(name, 16, "bold");
    for (const note of notes) write(note, 9);
    doc.y += 8;
  };

  const table = ({ columns, rows, totals }: Pick<Report, "columns" | "rows" | "totals">) => {
    const size = columns.length > 12 ? 6.5 : columns.length > 8 ? 7.5 : 9;
    const pad = 4;
    const show = (cell: string | number | undefined) => (typeof cell === "number" ? naira(cell) : (cell ?? ""));
    const every = [...rows, ...(totals ? [totals] : [])];
    const right = columns.map((_, i) => i > 0 && every.some((r) => typeof r[i] === "number" || /^[\d,.%]+$/.test(String(r[i] ?? ""))));
    doc.fontSize(size);
    // The space each column would like, squeezed only where the text can wrap.
    const measure = (text: string, weight: string) => doc.font(weight).widthOfString(text);
    const want = columns.map((c, i) => Math.max(...every.slice(0, 400).map((r) => measure(show(r[i]), "bold")), Math.max(...c.split(" ").map((w) => measure(w, "bold")))) + 2 * pad + 1);
    const firm = want.map((w, i) => (right[i] ? w : 0)).reduce((a, b) => a + b, 0);
    const soft = want.reduce((a, b) => a + b, 0) - firm;
    const spare = width - firm;
    const all = firm + soft;
    const widths = all <= width ? want.map((w) => w + ((width - all) * w) / all) : spare > soft * 0.35 ? want.map((w, i) => (right[i] ? w : (w * spare) / soft)) : want.map((w) => (w * width) / all);
    const line = (cells: (string | number | undefined)[], weight: "plain" | "bold", fill?: string) => {
      const texts = columns.map((_, i) => show(cells[i]));
      doc.font(weight).fontSize(size);
      const height = Math.max(...texts.map((t, i) => doc.heightOfString(t || " ", { width: widths[i] - 2 * pad }))) + 2 * pad;
      if (doc.y + height > bottom()) {
        doc.addPage();
        if (weight !== "bold" || !fill) header();
        doc.font(weight).fontSize(size);
      }
      const top = doc.y;
      if (fill) doc.rect(MARGIN, top, width, height).fill(fill);
      let x = MARGIN;
      for (const [i, text] of texts.entries()) {
        doc.fillColor(fill === INK ? "#ffffff" : INK).text(text, x + pad, top + pad, { width: widths[i] - 2 * pad, align: right[i] ? "right" : "left" });
        x += widths[i];
      }
      doc.y = top + height;
      if (!fill) doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + width, doc.y).lineWidth(0.3).strokeColor("#b9aec2").stroke();
    };
    const header = () => line(columns, "bold", INK);
    header();
    for (const row of rows) line(row, /^(Total |Gross)/.test(String(row[0])) ? "bold" : "plain");
    if (!rows.length) line(["Nothing to show."], "plain");
    if (totals) line(totals, "bold");
    doc.y += 12;
  };

  // ---------- invoices and waybills: the same facts, laid out differently ----------

  /** Writes text in a box and gives back its height. */
  const at = (text: string, x: number, y: number, w: number, size: number, weight: "plain" | "bold" = "plain", colour = INK, align: "left" | "right" | "center" = "left") => {
    doc.font(weight).fontSize(size).fillColor(colour);
    const h = doc.heightOfString(text || " ", { width: w });
    doc.text(text, x, y, { width: w, align });
    return h;
  };
  const tall = (text: string, w: number, size: number, weight: "plain" | "bold" = "plain") => doc.font(weight).fontSize(size).heightOfString(text || " ", { width: w });
  const small = (text: string, x: number, y: number, w: number, colour = MUTED) => at(text.toUpperCase(), x, y, w, 7, "bold", colour);
  const qty = (n: string) => (Number.isFinite(Number(n)) ? Number(n).toLocaleString("en-NG", { maximumFractionDigits: 3 }) : n);

  type Col = { name: string; w: number; right?: boolean };
  const itemTable = (cols: Col[], rows: string[][], look: "filled" | "ruled") => {
    const pad = 5;
    const flex = width - cols.reduce((t, c) => t + c.w, 0);
    const ws = cols.map((c) => c.w || flex);
    const head = () => {
      const top = doc.y;
      const h = 20;
      if (look === "filled") doc.rect(MARGIN, top, width, h).fill(INK);
      else doc.rect(MARGIN, top, width, h).fillAndStroke(PALE, INK);
      let x = MARGIN;
      cols.forEach((c, i) => {
        at(c.name.toUpperCase(), x + pad, top + 6.5, ws[i] - 2 * pad, 7.5, "bold", look === "filled" ? "#ffffff" : INK, c.right ? "right" : "left");
        x += ws[i];
      });
      doc.y = top + h;
    };
    head();
    rows.forEach((row, r) => {
      const h = Math.max(...row.map((t, i) => tall(t, ws[i] - 2 * pad, 9))) + 2 * pad + 2;
      if (doc.y + h > bottom()) {
        doc.addPage();
        head();
      }
      const top = doc.y;
      if (look === "filled" && r % 2) doc.rect(MARGIN, top, width, h).fill(PALE);
      let x = MARGIN;
      row.forEach((t, i) => {
        at(t, x + pad, top + pad + 1, ws[i] - 2 * pad, 9, "plain", INK, cols[i].right ? "right" : "left");
        if (look === "ruled" && i) doc.moveTo(x, top).lineTo(x, top + h).lineWidth(0.5).strokeColor(LINE).stroke();
        x += ws[i];
      });
      doc.y = top + h;
      if (look === "ruled") doc.rect(MARGIN, top, width, h).lineWidth(0.5).strokeColor(LINE).stroke();
      else doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + width, doc.y).lineWidth(0.3).strokeColor(LINE).stroke();
    });
  };

  const status = (s: Sheet) => {
    if (s.warning) {
      room(40);
      const top = doc.y;
      doc.rect(MARGIN, top, width, 30).lineWidth(2).strokeColor("#b3261e").stroke();
      at(s.warning.toUpperCase(), MARGIN, top + 9, width, 12, "bold", "#b3261e", "center");
      doc.y = top + 40;
    } else if (s.signed) {
      signature(s);
    } else if (s.seal) {
      room(34);
      const top = doc.y;
      doc.rect(MARGIN, top, width, 26).lineWidth(1).strokeColor("#1d6b40").stroke();
      at(s.seal, MARGIN + 10, top + 8, width - 20, 9.5, "bold", "#1d6b40");
      doc.y = top + 34;
    }
  };

  /** The round company stamp, size points across, its top left corner at x, y, turned a little like a real one. */
  const stamp = (date: string, x: number, y: number, size: number, turn = -10) => {
    const k = size / 200;
    const cx = x + size / 2;
    const cy = y + size / 2;
    doc.save();
    doc.rotate(turn, { origin: [cx, cy] });
    doc.opacity(0.88);
    for (const c of STAMP_RINGS) doc.circle(cx, cy, c.r * k).lineWidth(c.width * k).strokeColor(STAMP_INK).stroke();
    doc.font("bold").fillColor(STAMP_INK);
    const letter = (text: string, lx: number, ly: number, size: number, angle: number, spacing = 0) => {
      doc.save();
      doc.rotate(angle, { origin: [cx, cy] });
      doc.fontSize(size * k);
      const w = doc.widthOfString(text, { characterSpacing: spacing * k });
      doc.text(text, x + lx * k - w / 2, y + ly * k, { lineBreak: false, baseline: "alphabetic", characterSpacing: spacing * k });
      doc.restore();
    };
    for (const l of stampLetters()) letter(l.ch, l.x, l.y, l.size, l.angle);
    for (const l of stampMiddle(date)) letter(l.text, 100, l.y, l.size, 0, 1);
    doc.restore();
  };

  /** Signed and valid: the director's signature over a line, the name under it, and the stamp beside it. */
  const signature = (s: Sheet) => {
    const v = s.signed!;
    room(108);
    const top = doc.y + 2;
    const lineY = top + 60;
    const lineW = 210;
    small("Authorised signature", MARGIN, top, lineW);
    if (v.hand && hand) doc.image(hand, MARGIN + 6, top + 10, { fit: [lineW - 40, 48], valign: "bottom" });
    else if (!v.hand) at("p.p.", MARGIN + 6, lineY - 18, 40, 11, "bold", SIGN_INK);
    doc.moveTo(MARGIN, lineY).lineTo(MARGIN + lineW, lineY).lineWidth(0.8).strokeColor(INK).stroke();
    const nh = at(v.name, MARGIN, lineY + 5, lineW, 10, "bold");
    at(`${v.title}, ${COMPANY.name}`, MARGIN, lineY + 7 + nh, lineW, 8, "plain", MUTED);
    stamp(v.stamp, MARGIN + lineW - 70, top - 4, 98);
    if (s.seal) {
      const sx = MARGIN + lineW + 60;
      small("Approval", sx, top + 14, width - lineW - 60);
      at(s.seal, sx, top + 26, width - lineW - 60, 9, "bold", "#1d6b40");
    }
    doc.y = top + 98;
  };
  const hash = (s: Sheet) => {
    room(22);
    at(`${s.number}, version ${s.version}. Check code ${s.hash}`, MARGIN, doc.y, width, 6.5, "plain", MUTED);
  };

  const invoice = (s: Sheet) => {
    const v = s.invoice!;
    doc.rect(0, 0, doc.page.width, 6).fill(ACCENT);
    const top = MARGIN;
    doc.image(LOGO(), MARGIN, top, { height: 62 });
    const tx = MARGIN + 74;
    let y = top + at(COMPANY.name, tx, top, 240, 13, "bold");
    for (const line of [`RC ${COMPANY.rc}`, COMPANY.address, COMPANY.phone, COMPANY.email]) y += at(line, tx, y, 240, 8.5, "plain", MUTED);
    const rx = MARGIN + width - 210;
    at("INVOICE", rx, top - 4, 210, 28, "bold", ACCENT, "right");
    let ry = top + 38;
    for (const [label, value] of [["Invoice no.", s.number], ["Date", s.date], ["Order", s.order]]) {
      at(label, rx, ry, 100, 9, "plain", MUTED);
      ry += at(value, rx + 70, ry, 140, 9, "bold", INK, "right") + 2;
    }
    doc.y = Math.max(y, ry, top + 62) + 14;
    doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + width, doc.y).lineWidth(0.8).strokeColor(LINE).stroke();
    doc.y += 14;

    // Who pays, and how.
    const half = (width - 14) / 2;
    const pay = `Please quote ${s.number} when you pay. Pay only into the account we confirm to you by phone on ${COMPANY.phone}.`;
    const boxH = Math.max(tall(v.bill_to, half - 24, 11, "bold") + tall(v.bill_address ?? "", half - 24, 9), tall(pay, half - 24, 9)) + 36;
    room(boxH + 10);
    const by = doc.y;
    doc.rect(MARGIN, by, half, boxH).fill(PALE);
    small("Bill to", MARGIN + 12, by + 10, half - 24);
    const bh = at(v.bill_to, MARGIN + 12, by + 22, half - 24, 11, "bold");
    if (v.bill_address) at(v.bill_address, MARGIN + 12, by + 24 + bh, half - 24, 9);
    doc.rect(MARGIN + half + 14, by, half, boxH).lineWidth(0.8).strokeColor(LINE).stroke();
    small("Payment", MARGIN + half + 26, by + 10, half - 24);
    at(pay, MARGIN + half + 26, by + 22, half - 24, 9);
    doc.y = by + boxH + 16;

    itemTable(
      [{ name: "#", w: 26 }, { name: "Description", w: 0 }, { name: "Quantity", w: 82, right: true }, { name: "Unit price", w: 92, right: true }, { name: "Amount", w: 98, right: true }],
      s.items.map((item, i) => [String(i + 1), item.product, `${qty(item.quantity)} ${item.unit}`, naira(item.unit_price ?? 0), naira(item.line_total ?? 0)]),
      "filled",
    );

    // Totals on the right, the amount in words on the left.
    const tw = 230;
    const lines: [string, string][] = [
      ...(v.discount ? ([["Goods", naira(v.discount.subtotal)], [v.discount.label, `-${naira(v.discount.amount)}`]] as [string, string][]) : []),
      ...(v.tax > 0 ? ([["Subtotal (before VAT)", naira(v.total - v.tax)], [`VAT ${v.vat_percent ?? ""}%`, naira(v.tax)]] as [string, string][]) : []),
    ];
    const th = lines.length * 18 + 30;
    room(Math.max(th, 60) + 16);
    const ty = doc.y + 10;
    let ly = ty;
    for (const [label, value] of lines) {
      at(label, MARGIN + width - tw + 10, ly + 4, tw - 110, 9, "plain", MUTED);
      at(value, MARGIN + width - 110, ly + 4, 100, 9, "plain", INK, "right");
      ly += 18;
    }
    doc.rect(MARGIN + width - tw, ly, tw, 28).fill(ACCENT);
    at("TOTAL DUE", MARGIN + width - tw + 10, ly + 9, 100, 10, "bold", "#ffffff");
    at(naira(v.total), MARGIN + width - 130, ly + 8, 120, 11, "bold", "#ffffff", "right");
    small("Amount in words", MARGIN, ty + 4, width - tw - 20);
    const wh = at(v.words, MARGIN, ty + 15, width - tw - 20, 9.5, "bold");
    doc.y = Math.max(ly + 28, ty + 15 + wh) + 18;

    if (v.item_list || s.notes) {
      const text = [v.item_list && `Prices as approved on item list ${v.item_list}.`, s.notes].filter(Boolean).join(" ");
      room(tall(text, width, 9) + 20);
      const ny = doc.y;
      small("Notes", MARGIN, ny, width);
      doc.y = ny + 11;
      doc.y += at(text, MARGIN, doc.y, width, 9) + 12;
    }
    status(s);
    room(30);
    at("Thank you for your business.", MARGIN, doc.y, width, 10, "bold", ACCENT);
    doc.y += 18;
    hash(s);
  };

  const waybill = (s: Sheet) => {
    const v = s.waybill!;
    const top = MARGIN;
    doc.image(LOGO(), MARGIN, top, { height: 42 });
    const tx = MARGIN + 52;
    at(COMPANY.name, tx, top + 2, width - 52, 12, "bold");
    at(`RC ${COMPANY.rc}  \u00b7  ${COMPANY.address}`, tx, top + 19, width - 52, 8, "plain", MUTED);
    at(`${COMPANY.phone}  \u00b7  ${COMPANY.email}`, tx, top + 30, width - 52, 8, "plain", MUTED);
    // A dark band, so a waybill is told from an invoice across the room.
    const band = top + 54;
    doc.rect(MARGIN, band, width, 36).fill(INK);
    at(v.pickup ? "WAYBILL  \u00b7  COLLECTION" : "WAYBILL  \u00b7  DELIVERY", MARGIN + 14, band + 10, width / 2, 16, "bold", "#ffffff");
    at(`No. ${s.number}`, MARGIN + width / 2, band + 12, width / 2 - 14, 13, "bold", "#ffffff", "right");
    doc.y = band + 48;

    // Boxes in a row.
    const cells: [string, string][] = [["Date", s.date], ["Order no.", s.order], ...(v.invoice_number ? [["Invoice no.", v.invoice_number] as [string, string]] : []), ["Method", v.pickup ? "Customer collects" : "We deliver"]];
    const cw = width / cells.length;
    const cy = doc.y;
    cells.forEach(([label, value], i) => {
      doc.rect(MARGIN + i * cw, cy, cw, 36).lineWidth(0.8).strokeColor(INK).stroke();
      small(label, MARGIN + i * cw + 8, cy + 7, cw - 16);
      at(value, MARGIN + i * cw + 8, cy + 18, cw - 16, 9.5, "bold");
    });
    doc.y = cy + 48;

    // From and to.
    const half = width / 2;
    const from = [COMPANY.name, COMPANY.address, COMPANY.phone].join("\n");
    const to = [v.customer, v.phone, v.pickup ? "Collecting from our office" : (v.address ?? "")].filter(Boolean).join("\n");
    const fh = Math.max(tall(from, half - 24, 9), tall(to, half - 24, 9)) + 30;
    room(fh + 10);
    const fy = doc.y;
    for (const [i, label, text] of [[0, "From (sender)", from], [1, v.pickup ? "To (collected by the customer)" : "To (receiver)", to]] as const) {
      doc.rect(MARGIN + i * half, fy, half, fh).lineWidth(0.8).strokeColor(INK).stroke();
      small(label, MARGIN + i * half + 12, fy + 9, half - 24, ACCENT);
      at(text, MARGIN + i * half + 12, fy + 21, half - 24, 9);
    }
    doc.y = fy + fh;

    // Who carries the goods.
    const carry: [string, string][] = [[v.pickup ? "Collected by" : "Driver", v.person], ["Phone", v.person_phone], ["Vehicle", v.vehicle ?? "None"]];
    const ky = doc.y;
    const kw = width / 3;
    carry.forEach(([label, value], i) => {
      doc.rect(MARGIN + i * kw, ky, kw, 34).lineWidth(0.8).strokeColor(INK).stroke();
      small(label, MARGIN + i * kw + 12, ky + 7, kw - 24, ACCENT);
      at(value, MARGIN + i * kw + 12, ky + 18, kw - 24, 9.5, "bold");
    });
    doc.y = ky + 48;

    if (s.scan) {
      const m = qrModules(s.scan);
      const cell = 76 / m.length;
      const qy = doc.y;
      doc.rect(MARGIN, qy, width, 92).lineWidth(0.8).strokeColor(INK).stroke();
      m.forEach((row, r) => row.forEach((dark, c) => { if (dark) doc.rect(MARGIN + 8 + c * cell, qy + 8 + r * cell, cell, cell).fill("#000000"); }));
      at("Proof of delivery", MARGIN + 100, qy + 22, width - 110, 10, "bold");
      at("Scan with a phone camera when the goods leave the store, and again when they arrive. Each scan is recorded with the time.", MARGIN + 100, qy + 38, width - 120, 9, "plain", MUTED);
      doc.y = qy + 104;
    }

    itemTable(
      [{ name: "#", w: 26 }, { name: "Goods", w: 0 }, { name: "Quantity", w: 80, right: true }, { name: "Unit", w: 70 }, { name: "Checked", w: 64 }],
      s.items.map((item, i) => [String(i + 1), item.product, qty(item.quantity), item.unit, ""]),
      "ruled",
    );
    doc.y += 6;
    at(`${s.items.length === 1 ? "1 line" : `${s.items.length} lines`} of goods. No prices are shown on a waybill.`, MARGIN, doc.y, width, 8.5, "plain", MUTED);
    doc.y += 18;
    if (s.notes) {
      room(tall(s.notes, width, 9) + 20);
      const ny = doc.y;
      small("Notes", MARGIN, ny, width);
      doc.y = ny + 11;
      doc.y += at(s.notes, MARGIN, doc.y, width, 9) + 12;
    }

    // Three people sign on paper.
    room(150);
    at("Received the goods above complete and in good condition, except as written here:", MARGIN, doc.y, width, 9);
    doc.y += 24;
    doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + width, doc.y).lineWidth(0.5).strokeColor(MUTED).stroke();
    doc.y += 16;
    const sw = (width - 24) / 3;
    const sy = doc.y;
    ["Dispatched by (for the company)", v.pickup ? "Collected by" : "Driver", "Received by (customer)"].forEach((label, i) => {
      const x = MARGIN + i * (sw + 12);
      doc.rect(x, sy, sw, 92).lineWidth(0.8).strokeColor(INK).stroke();
      small(label, x + 10, sy + 8, sw - 20, ACCENT);
      ["Name", "Signature", "Date"].forEach((line, j) => {
        const ly = sy + 34 + j * 20;
        at(line, x + 10, ly - 8, 60, 7.5, "plain", MUTED);
        doc.moveTo(x + 58, ly).lineTo(x + sw - 10, ly).lineWidth(0.5).strokeColor(MUTED).stroke();
      });
    });
    doc.y = sy + 100;
    status(s);
    hash(s);
  };

  let first = true;
  if (!bare) {
    head(title, about);
    first = false;
  }
  for (const b of blocks) {
    if (b.kind === "sheet") {
      if (!first) doc.addPage();
      first = false;
      doc.y = MARGIN;
      if (b.sheet.kind === "invoice") invoice(b.sheet);
      else waybill(b.sheet);
      continue;
    }
    if (first) {
      head(title, about);
      first = false;
    }
    if (b.kind === "page") {
      doc.addPage();
      head(b.title, []);
    } else if (b.kind === "text") {
      room(24);
      write(b.text, b.warn ? 12 : 9.5, b.strong || b.warn ? "bold" : "plain", b.warn ? "#b00020" : INK);
      doc.y += 6;
    } else if (b.kind === "facts") {
      for (const [label, value] of b.rows) {
        doc.font("plain").fontSize(9.5);
        const height = doc.heightOfString(value || " ", { width: width - 130 });
        room(height + 4);
        const top = doc.y;
        doc.fillColor("#5d4a69").text(label, MARGIN, top, { width: 124 });
        doc.fillColor(INK).text(value, MARGIN + 130, top, { width: width - 130 });
        doc.y = top + height + 4;
      }
      doc.y += 8;
    } else if (b.kind === "seal") {
      doc.font("plain").fontSize(9);
      const height = b.lines.reduce((h, l) => h + doc.heightOfString(l, { width: width - 24 }) + 2, 18);
      room(height + 8);
      const top = doc.y;
      doc.roundedRect(MARGIN, top, width, height, 8).lineWidth(1).strokeColor("#1d8a4c").stroke();
      doc.y = top + 9;
      for (const [i, l] of b.lines.entries()) {
        doc.font(i ? "plain" : "bold").fontSize(9).fillColor(INK).text(l, MARGIN + 12, doc.y, { width: width - 24 });
        doc.y += 2;
      }
      doc.y = top + height + 10;
    } else {
      if (b.heading) {
        room(60);
        write(b.heading, 12, "bold");
        doc.y += 4;
      }
      table(b.report);
    }
  }

  const { start, count } = doc.bufferedPageRange();
  for (let i = start; i < start + count; i++) {
    doc.switchToPage(i);
    // Writing below the margin would otherwise start a new page.
    doc.page.margins.bottom = 0;
    doc.font("plain").fontSize(7.5).fillColor("#5d4a69");
    doc.text(`${COMPANY.name}. Made ${when(new Date())} by ${by}.`, MARGIN, doc.page.height - MARGIN - 4, { width: width - 90, lineBreak: false });
    doc.text(`Page ${i - start + 1} of ${count}`, MARGIN, doc.page.height - MARGIN - 4, { width, align: "right", lineBreak: false });
  }
  doc.end();
  return done;
}
