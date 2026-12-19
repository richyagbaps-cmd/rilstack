import { refuse } from "./input.ts";

/** One line of a bank statement. Money is in kobo, and money out is negative. */
export type BankLine = {
  on: string; description: string; amount: number; balance: number | null; doubt: boolean;
  /** What a picture did not show clearly: "date", "description", "amount" or "balance". */
  unsure?: string[];
  /** What was printed, as it was read. */
  raw?: string;
};
export type Statement = { lines: BankLine[]; opening: number | null; closing: number | null; checked: boolean };
/** A piece of text and where it starts and ends across the page. */
export type Piece = { text: string; from: number; to: number; /** Out of 100, for text read from a picture. */ sure?: number };
/** One line of print: how far down its page it is, and how tall the letters are. */
export type Print = { page: number; down: number; tall: number; pieces: Piece[] };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DATE = /^\s*(?:(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})|(\d{1,2})(?:[-/. ](\d{1,2})[-/.](\d{4}|\d{2})|[-/. ]?([A-Za-z]{3})[a-z]*\.?,?[-/. ]?'?(\d{4}|\d{2})))(?![\d])/;

/** Reads the day a cell starts with, day before month as banks here write it. */
export function readDay(value: string): { on: string; rest: string } | null {
  const m = value.match(DATE);
  if (!m) return null;
  const year = Number(m[1] ?? m[6] ?? m[8]);
  const month = m[7] ? MONTHS.indexOf(m[7].toLowerCase()) + 1 : Number(m[2] ?? m[5]);
  const day = Number(m[3] ?? m[4]);
  const date = new Date(Date.UTC(year < 100 ? 2000 + year : year, month - 1, day));
  if (!month || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return { on: date.toISOString().slice(0, 10), rest: value.slice(m[0].length).replace(/^[\sT]*\d{1,2}:\d\d(:\d\d)?(\.\d+)?\s*([AP]M)?/i, "").trim() };
}

/** "-1,250.50", "(1,250.50)" and "1,250.50 DR" are money out. */
export function readMoney(value: string): number | null {
  const m = value.trim().match(/^([-(+]?)\s*(?:₦|NGN|N)?\s*([-(]?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*\)?\s*(-|CR|DR|C|D)?\.?$/i);
  if (!m) return null;
  const kobo = Number(m[3].replaceAll(",", "")) * 100 + Number((m[4] ?? "").padEnd(2, "0"));
  const out = /[-(]/.test(m[1] + m[2]) || /^(-|DR?)$/i.test(m[5] ?? "");
  return out ? -kobo : kobo;
}

/** Text read from a picture with less certainty than this is shown to the person in yellow. */
export const SURE = 80;

const HEADINGS: [string, RegExp][] = [
  ["balance", /balance|^bal\b/i],
  ["out", /debit|withdraw|paid out|money out|payments?$|^dr\b/i],
  ["in", /credit|deposit|lodg|paid in|money in|receipts?$|^cr\b/i],
  ["amount", /amount/i],
  ["way", /^(type|dr ?\/ ?cr|cr ?\/ ?dr|d\/c|transaction type)$/i],
  ["value", /value date|val\.? ?date/i],
  ["date", /date|^day$/i],
  ["words", /descr|narrat|remark|detail|particular|beneficiary|transaction$/i],
];
export type Columns = Record<string, number>;

/** Finds the line of headings, and which column holds what. */
export function headings(rows: string[][]): { at: number; columns: Columns } | null {
  for (const [at, row] of rows.slice(0, 80).entries()) {
    const columns: Columns = {};
    for (const [i, cell] of row.entries()) {
      const name = HEADINGS.find(([, words]) => words.test(cell.trim()))?.[0];
      if (name && !(name in columns)) columns[name] = i;
    }
    if ("date" in columns && (("out" in columns && "in" in columns) || "amount" in columns)) return { at, columns };
  }
  return null;
}

const wordsOnly = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 300);

/** Checks every balance against the one before, and puts the oldest line first. */
function finish(lines: BankLine[], opening: number | null, printed: number | null = null): Statement {
  const follows = (list: BankLine[]) =>
    list.slice(1).filter((l, i) => l.balance !== null && list[i].balance !== null && list[i].balance! + l.amount === l.balance).length;
  const turned = [...lines].reverse();
  // The balances say which way the list runs. Dates only decide when the balances cannot.
  const [down, up, dated] = [follows(lines), follows(turned), lines.filter((l) => l.on)];
  const newestFirst = up > down || (up === down && dated.length > 1 && dated[0].on > dated.at(-1)!.on);
  const list = newestFirst ? turned : lines;
  const start = list[0]?.balance != null && !list[0].doubt ? list[0].balance - list[0].amount : null;
  let before = opening ?? start;
  for (const line of list) {
    if (line.balance === null) continue;
    if (before !== null && before + line.amount !== line.balance) line.doubt = true;
    before = line.balance;
  }
  const closing = printed ?? list.findLast((l) => l.balance !== null)?.balance ?? null;
  return { lines: list, opening: opening ?? start, closing, checked: closing !== null && list.every((l) => l.balance !== null && !l.doubt) };
}

/** A spreadsheet or CSV file: every cell is already apart. */
export function fromRows(rows: string[][], chosen?: { at: number; columns: Columns }): Statement {
  const found = chosen ?? headings(rows) ?? refuse("The headings of this file could not be found. It needs a date, a description and amounts.");
  const { at, columns: c } = found;
  const lines: BankLine[] = [];
  let opening: number | null = null;
  for (const row of rows.slice(at + 1)) {
    const cell = (name: string) => (name in c ? (row[c[name]] ?? "").trim() : "");
    const balance = readMoney(cell("balance"));
    if (/opening balance|balance b\/?f|brought forward/i.test(row.join(" "))) {
      opening ??= balance ?? row.map(readMoney).findLast((m) => m !== null) ?? null;
      continue;
    }
    const day = readDay(cell("date")) ?? readDay(cell("value"));
    if (!day) continue;
    const [out, into] = [Math.abs(readMoney(cell("out")) ?? 0), Math.abs(readMoney(cell("in")) ?? 0)];
    let amount = into - out;
    if (!("out" in c)) {
      amount = readMoney(cell("amount")) ?? 0;
      if (/^d|debit|out/i.test(cell("way"))) amount = -Math.abs(amount);
    }
    if (!amount) continue;
    lines.push({ on: day.on, description: wordsOnly(cell("words")), amount, balance, doubt: !!(into && out), raw: wordsOnly(row.join(" | ")) });
  }
  return finish(lines, opening);
}

/**
 * A PDF: only text at places on a page. A line starts with a date and ends with its amount and the new
 * balance, and the change in the balance says whether the money came in or went out.
 */
export function fromPage(prints: Print[]): Statement {
  type Draft = { on: string; words: string[]; above: string[]; below: string[]; money: { kobo: number; to: number; sure?: number }[]; print: Print };
  const drafts: Draft[] = [];
  let opening: number | null = null;
  let closing: number | null = null;
  let edges: { out?: number; in?: number } = {};
  // Lines of words with no date of their own, waiting to be given to the line above or below them.
  let loose: Print[] = [];
  const MONEY = /^[-(+]?\s*(?:₦|NGN)?\s*-?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}\)?\s*(?:CR|DR|-)?$/i;
  const text = (p: Print) => p.pieces.map((x) => x.text.trim()).join(" ");
  const gap = (a: Print, b: Print) => (a.page === b.page ? b.down - a.down : Infinity);
  const near = (a: Print, b: Print) => gap(a, b) <= 1.6 * Math.max(a.tall, b.tall);
  /** Long descriptions wrap below their date, or around it. The widest space is where one ends and the next begins. */
  const share = (before: Draft | undefined, after: Draft | undefined) => {
    const chain = [...(before ? [before.print] : []), ...loose, ...(after ? [after.print] : [])];
    const gaps = chain.slice(1).map((p, i) => gap(chain[i], p));
    const widest = gaps.lastIndexOf(Math.max(...gaps));
    for (const [i, p] of loose.entries()) {
      const at = before ? i + 1 : i;
      const whole = before && after && before.print.page === after.print.page;
      const up = whole ? at <= widest : before && chain.slice(0, at + 1).every((c, n) => !n || near(chain[n - 1], c));
      const down = whole ? at > widest : after && chain.slice(at).every((c, n, list) => !n || near(list[n - 1], c));
      if (up) before!.below.push(text(p));
      else if (down) after!.above.push(text(p));
    }
    loose = [];
  };
  for (const print of prints) {
    const row = print.pieces;
    const all = text(print);
    const hasMoney = row.some((p) => MONEY.test(p.text.trim()));
    const [out, into] = [row.find((p) => HEADINGS[1][1].test(p.text.trim())), row.find((p) => HEADINGS[2][1].test(p.text.trim()))];
    if (out && into && !hasMoney) {
      edges = { out: out.to, in: into.to };
      loose = [];
      continue;
    }
    const money = row.filter((p) => MONEY.test(p.text.trim())).map((p) => ({ kobo: readMoney(p.text)!, to: p.to, sure: p.sure }));
    if (/opening balance|balance b\/?f|brought forward/i.test(all) && !drafts.length) {
      if (money.length) opening = money.at(-1)!.kobo;
      loose = [];
      continue;
    }
    if (/closing balance|^\s*total|page \d+( of|\/)|balance c\/?f/i.test(all)) {
      if (drafts.length && money.length && /closing balance|balance c\/?f/i.test(all)) closing = money.at(-1)!.kobo;
      continue;
    }
    // In a picture a date can be smudged. The line is kept with no date, for a person to fill in, and never dropped.
    const smudged = row[0]?.sure !== undefined && money.length > 1 && row.length > money.length && /\d/.test(row[0].text) && !MONEY.test(row[0].text.trim());
    const day = readDay(row[0]?.text ?? "") ?? (smudged ? { on: "", rest: row[0].text.replace(/^[\d\s/.,\-|]+/, "").trim() } : null);
    let words = row.filter((p) => !MONEY.test(p.text.trim())).map((p) => p.text.trim());
    if (day && money.length) {
      words[0] = day.rest;
      // The value date is another date beside the first.
      words = words.map((w) => readDay(w)?.rest ?? w).filter((w) => w && w !== "-");
      const draft: Draft = { on: day.on, words, above: [], below: [], money, print };
      share(drafts.at(-1), draft);
      drafts.push(draft);
      closing = null;
    } else if (!money.length && words.length) loose.push(print);
  }
  share(drafts.at(-1), undefined);
  const lines: BankLine[] = [];
  const amountOf = (d: Draft) => {
    const before = d.money.slice(0, -1).filter((m) => m.kobo !== 0);
    return before.length === 1 ? before[0] : null;
  };
  const balanceOf = (d: Draft) => (d.money.length > 1 ? d.money.at(-1)!.kobo : null);
  const steps = (list: Draft[]) =>
    list.slice(1).filter((d, i) => {
      const [a, b, m] = [balanceOf(list[i]), balanceOf(d), amountOf(d)];
      return a !== null && b !== null && m && Math.abs(b - a) === Math.abs(m.kobo);
    }).length;
  const dated = drafts.filter((d) => d.on);
  const [down, up] = [steps(drafts), steps([...drafts].reverse())];
  const newestFirst = up > down || (up === down && dated.length > 1 && dated[0].on > dated.at(-1)!.on);
  for (const [i, d] of drafts.entries()) {
    const found = amountOf(d) ?? (d.money.length === 1 ? d.money[0] : null);
    if (!found) continue;
    const size = Math.abs(found.kobo);
    const balance = balanceOf(d);
    // The balance before this line is above it, or below it when the newest comes first.
    const other = newestFirst ? (i + 1 < drafts.length ? balanceOf(drafts[i + 1]) : opening) : i ? balanceOf(drafts[i - 1]) : opening;
    let amount = balance !== null && other !== null && Math.abs(balance - other) === size ? balance - other : 0;
    const { out, in: into } = edges;
    if (!amount && out !== undefined && into !== undefined) amount = Math.abs(found.to - out) < Math.abs(found.to - into) ? -size : size;
    const sure = amount !== 0 || found.kobo < 0;
    const weak = (n?: number) => n !== undefined && n < SURE;
    const unsure = [
      (!d.on || weak(d.print.pieces[0].sure)) && "date",
      d.print.pieces.slice(1).some((p) => weak(p.sure) && !MONEY.test(p.text.trim())) && "description",
      weak(found.sure) && "amount",
      d.money.length > 1 && weak(d.money.at(-1)!.sure) && "balance",
    ].filter(Boolean) as string[];
    lines.push({
      on: d.on, description: wordsOnly([...d.above, ...d.words, ...d.below].join(" ")), amount: amount || found.kobo, balance, doubt: !sure,
      raw: text(d.print), ...(unsure.length && { unsure }),
    });
  }
  return finish(lines, opening, closing);
}

/** Text split at commas, semicolons or tabs, with quotes respected. */
export function splitCsv(text: string): string[][] {
  const head = text.split(/\r?\n/).slice(0, 40).join("\n");
  const count = (c: string) => head.split(c).length;
  const by = [",", ";", "\t"].sort((a, b) => count(b) - count(a))[0];
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const row = rows.at(-1)!;
    if (quoted) {
      if (ch !== '"') row[row.length - 1] += ch;
      else if (text[i + 1] === '"') row[row.length - 1] += text[++i];
      else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === by) row.push("");
    else if (ch === "\n") rows.push([""]);
    else if (ch !== "\r") row[row.length - 1] += ch;
  }
  return rows;
}

/** Puts printed text back into columns, under the line of headings that has the most of `words`. */
export function gridOf(prints: Print[], words: RegExp): string[][] {
  const score = (p: Print) => p.pieces.filter((x) => words.test(x.text.trim())).length;
  const head = prints.slice(0, 80).reduce<Print | null>((best, p) => (score(p) > (best ? score(best) : 2) ? p : best), null);
  if (!head) return prints.map((p) => p.pieces.map((x) => x.text.trim()));
  const columns = head.pieces;
  const distance = (a: Piece, b: Piece) => Math.max(0, Math.max(a.from, b.from) - Math.min(a.to, b.to)) || Math.abs(a.from + a.to - b.from - b.to) / 1000;
  return [
    columns.map((c) => c.text.trim()),
    ...prints.slice(prints.indexOf(head) + 1).filter((p) => score(p) < columns.length - 1).map((p) => {
      const row = columns.map(() => "");
      for (const piece of p.pieces) {
        const at = columns.reduce((best, c, i) => (distance(piece, c) < distance(piece, columns[best]) ? i : best), 0);
        row[at] = `${row[at]} ${piece.text.trim()}`.trim();
      }
      return row;
    }),
  ];
}
