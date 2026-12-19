import path from "node:path";
import PDFDocument from "pdfkit";
import { COMPANY } from "../app/company.ts";
import type { Report } from "./finance.ts";
import { naira, when } from "./rules.ts";

export type Block =
  | { kind: "facts"; rows: [string, string][] }
  | { kind: "table"; heading?: string; report: Pick<Report, "columns" | "rows" | "totals"> }
  | { kind: "text"; text: string; strong?: boolean; warn?: boolean }
  /** Who signed, what they signed and how. */
  | { kind: "seal"; lines: string[] }
  | { kind: "page"; title: string };

const font = (weight: "Regular" | "Bold") => path.join(process.cwd(), "assets", `NotoSans-${weight}.ttf`);
const INK = "#2b0f3a";
const MARGIN = 36;

/** A clean page with the company's name on it, from anything the app can show. */
export function makePdf({ title, about = [], blocks, by }: { title: string; about?: string[]; blocks: Block[]; by: string }): Promise<Buffer> {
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
    doc.image(path.join(process.cwd(), "public", "images", "rick-investments-logo.png"), MARGIN, top, { height: 46 });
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

  head(title, about);
  for (const b of blocks) {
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
