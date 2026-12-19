import { Refused, refuse } from "./input.ts";
import { fromPage, fromRows, headings, splitCsv, type Columns, type Piece, type Print, type Statement } from "./pages.ts";

export { fromPage, fromRows, readDay, readMoney, splitCsv, type BankLine, type Statement } from "./pages.ts";

const CELL = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
const plain = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#8358;/g, "₦").replace(/\s+/g, " ").trim();

/** A PDF that is only pictures of pages. The browser has to read those. */
export class Scanned extends Refused {}

async function pdf(data: Uint8Array, password?: string): Promise<Print[]> {
  const { getDocumentProxy } = await import("unpdf");
  let file;
  try {
    file = await getDocumentProxy(data, { password });
  } catch (error) {
    if ((error as Error).name === "PasswordException") {
      return refuse(password ? "That is not the password for this file." : "This file has a password. Type it and try again.");
    }
    return refuse("This PDF could not be opened.");
  }
  const rows: Print[] = [];
  for (let n = 1; n <= file.numPages; n++) {
    const page = await file.getPage(n);
    const lines: { y: number; tall: number; pieces: Piece[] }[] = [];
    for (const item of (await page.getTextContent()).items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const [x, y] = [item.transform[4], item.transform[5]];
      let line = lines.find((l) => Math.abs(l.y - y) < 3);
      if (!line) lines.push((line = { y, tall: item.height || 10, pieces: [] }));
      line.pieces.push({ text: item.str, from: x, to: x + item.width });
    }
    for (const line of lines.sort((a, b) => b.y - a.y)) {
      const joined: Piece[] = [];
      for (const p of line.pieces.sort((a, b) => a.from - b.from)) {
        const last = joined.at(-1);
        // Pieces of the same word or sentence sit close together; columns do not.
        if (last && p.from - last.to < 4) {
          last.text += (p.from - last.to > 1 ? " " : "") + p.text;
          last.to = p.to;
        } else joined.push({ ...p });
      }
      rows.push({ page: n, down: -line.y, tall: line.tall, pieces: joined });
    }
  }
  if (!rows.length) throw new Scanned("This PDF is a picture, so its text cannot be read. Choose to read it as a picture, or ask for Excel.");
  return rows;
}

/** Every table in a file. `exact` keeps numbers as typed instead of showing them as money. */
export async function readTables(data: Uint8Array, password?: string, exact = false): Promise<{ name: string; rows: string[][] }[] | Print[]> {
  const starts = String.fromCharCode(...data.slice(0, 5));
  if (starts === "%PDF-") return pdf(data, password);
  if (starts.startsWith("PK")) {
    const { default: readExcel } = await import("read-excel-file/node");
    const sheets = await readExcel(Buffer.from(data)).catch(() => refuse("This Excel file could not be opened."));
    const cell = (v: unknown) =>
      v instanceof Date ? v.toISOString().slice(0, 10) : typeof v !== "number" ? String(v ?? "") : exact ? String(Math.round(v * 1e6) / 1e6) : v.toFixed(2);
    return sheets.map((s) => ({ name: s.sheet, rows: s.data.map((row) => row.map(cell)) }));
  }
  if (data[0] === 0xd0 && data[1] === 0xcf) {
    return refuse("This is an old Excel file. Open it, choose Save As, pick Excel Workbook (.xlsx), and upload that.");
  }
  const text = new TextDecoder(data[0] === 0xff && data[1] === 0xfe ? "utf-16le" : "utf-8").decode(data).replace(/^\ufeff/, "");
  return [{
    name: "",
    rows: /<t[dh][\s>]/i.test(text) ? text.split(/<tr[\s>]/i).map((row) => [...row.matchAll(CELL)].map((m) => plain(m[1]))) : splitCsv(text),
  }];
}
export const isPrint = (read: { name: string; rows: string[][] }[] | Print[]): read is Print[] => !!read[0] && "pieces" in read[0];

/** A spreadsheet whose headings mean nothing to us: its first lines, for a person to say what each column is. */
export class Unmapped extends Error {
  rows: string[][];
  constructor(rows: string[][]) {
    super("Say what each column is.");
    this.rows = rows;
  }
}

/** Reads a statement as banks send it: PDF, Excel or CSV. `known` is how a person said the columns are set out. */
export async function readStatement(name: string, data: Uint8Array, password?: string, known?: { at: number; columns: Columns }): Promise<Statement> {
  const read = await readTables(data, password);
  let result: Statement;
  if (isPrint(read)) result = fromPage(read);
  else {
    const rows = (read.find((t) => headings(t.rows)) ?? read.toSorted((a, b) => b.rows.length - a.rows.length)[0])?.rows ?? [];
    if (!known && !headings(rows)) throw new Unmapped(rows.slice(0, 12));
    result = fromRows(rows, headings(rows) ?? known);
  }
  if (!result.lines.length) refuse(`No transactions were found in ${name}.`);
  return result;
}
