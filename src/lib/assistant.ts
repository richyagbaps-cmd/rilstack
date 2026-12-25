import Anthropic from "@anthropic-ai/sdk";
import type { Database, Query, Row } from "./db.ts";
import { REPORTS, candidates, chart, finance, owing } from "./finance.ts";
import { refuse } from "./input.ts";
import { naira, parseNaira, today, type User } from "./rules.ts";
import { isOffline } from "./offline.ts";
import { readDay } from "./statement.ts";
import { act } from "./workflow.ts";

// In Rick Books the AI runs on the office computer; on the live site it is Claude. Either way it only
// sorts and understands words: every amount, date and total is taken from the statement, the person's
// own message or the books, and a person approves each entry.

const AI = () => ({ url: process.env.RICK_AI_URL ?? "", key: process.env.RICK_AI_KEY ?? "" });

export async function aiReady() {
  if (!isOffline()) return Boolean(process.env.ANTHROPIC_API_KEY);
  const { url } = AI();
  if (!url) return false;
  return fetch(`${url}/health`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false);
}

/** Structured answers accept no length limits; the answer is checked against the message anyway. */
const plain = (schema: unknown): unknown =>
  Array.isArray(schema) ? schema.map(plain)
    : schema && typeof schema === "object" ? Object.fromEntries(Object.entries(schema).filter(([k]) => k !== "maxLength").map(([k, v]) => [k, plain(v)]))
      : schema;

async function askClaude<T>(system: string, message: string, schema: object): Promise<T> {
  const client = new Anthropic({ timeout: 90_000, maxRetries: 1 });
  let response: Anthropic.Beta.BetaMessage;
  try {
    response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      messages: [{ role: "user", content: message }],
      output_config: { effort: "low", format: { type: "json_schema", schema: plain(schema) as Record<string, unknown> } },
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      console.error("assistant: the AI key was refused");
      return refuse("The assistant is switched off on the live site: its key is missing or wrong.");
    }
    if (error instanceof Anthropic.RateLimitError) return refuse("The assistant is busy. Please try again in a minute.");
    if (error instanceof Anthropic.APIError) console.error(`assistant: AI error ${error.status}`);
    else console.error("assistant: could not reach the AI");
    return refuse("The assistant is not answering right now. Please try again in a minute.");
  }
  if (response.stop_reason === "refusal") return refuse("The assistant would not answer that. Please say it another way.");
  const text = response.content.find((b) => b.type === "text")?.text ?? "";
  try {
    return JSON.parse(text) as T;
  } catch {
    return refuse("The assistant could not answer that. Please say it another way.");
  }
}

export async function ask<T>(system: string, message: string, schema: object, most: number): Promise<T> {
  if (!isOffline()) return askClaude<T>(system, message, schema);
  const { url, key } = AI();
  const answer = await fetch(`${url}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(180_000),
    body: JSON.stringify({
      messages: [{ role: "system", content: system }, { role: "user", content: message }],
      temperature: 0,
      max_tokens: most,
      cache_prompt: true,
      chat_template_kwargs: { enable_thinking: false },
      response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema } },
    }),
  }).catch(() => refuse("The assistant is not answering. Close Rick Books and open it again."));
  if (!answer.ok) refuse("The assistant could not answer that. Please try again.");
  try {
    return JSON.parse((await answer.json()).choices[0].message.content) as T;
  } catch {
    return refuse("The assistant could not answer that. Please say it another way.");
  }
}

// ---------- what each bank line was for ----------

const NOISE = new Set(
  "nip trf transfer tfr from to ref web mob mobile app ussd pos atm bank ng nigeria the of for and via by ft neft inward outward payment pmt purchase instant session".split(" "),
);
/** The words that say who or what, without references and bank jargon. */
export const gist = (description: string) =>
  [...new Set(description.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !NOISE.has(w)))].sort().join(" ");

const CHARGE = /sms (alert|charge)|stamp duty|\bemtl\b|electronic money transfer levy|commission on|vat on|maintenance (fee|charge)|\bcot\b|card (fee|charge|maintenance)|transfer (fee|charge)|bank charge/i;

// Words that say by themselves what money was for. The AI is only needed when these say nothing, or disagree.
const WORDS: [string, RegExp, "out" | "in" | "both"][] = [
  ["1200", /\b(customs|clearing agent|container|cartons?|ctns?|shipment|stock ?fish|mackerel|herring|croaker|hake|titus|frozen|supplier)\b/i, "out"],
  ["6000", /\b(rent|lease|tenancy)\b/i, "out"],
  ["6010", /\b(salary|salaries|wages?|payroll|staff (pay|allowance|bonus)|(guard|driver|cleaner|security)('?s)? (pay|salary))\b/i, "out"],
  ["6020", /\b(petrol|filling station|dispatch( rider)?|logistics|waybill|haulage|transport|delivery|driver|van|truck|lorry|toll|uber|bolt|tyres?|tires?|alignment|mechanic)\b/i, "out"],
  ["6030", /\b(diesel|generator|electric(ity)?|nepa|phcn|[ie]kedc|prepaid (meter|token)|airtime|data (bundle|plan|sub)|internet|wifi|water|dstv|gotv|spectranet|smile data|starlink)\b/i, "out"],
  ["6040", /\b(printing|printer|stationery|letterhead|flyers?|repairs?|cleaning|software|laptop|photocopy|a4|paper|office (depot|supplies))\b/i, "out"],
  ["6070", /\b(tax|firs|lirs|nrs|paye|levy|withholding)\b/i, "out"],
  ["4900", /\b(interest|refund|cashback)\b/i, "in"],
  ["3000", /\b(capital|director'?s? loan|owner'?s? (money|equity|contribution))\b/i, "in"],
];
/** The one account these words point to, and the word that did, or null when none or several do. */
export function byWords(text: string, way: "out" | "in"): { code: string; word: string } | null {
  const hits = WORDS.flatMap(([code, find, side]) => {
    const word = side === way || side === "both" ? text.match(find)?.[0] : undefined;
    return word ? [{ code, word: word.toLowerCase() }] : [];
  });
  return hits.length === 1 ? hits[0] : null;
}

export type Choice = { value: string; label: string };
export type Suggestion = {
  id: string; day: string; description: string; amount: number; bank: string;
  value: string; why: string; guess: boolean;
  /** Choices for this line alone: entries, orders and bills with exactly this amount. */
  own: Choice[];
};

export async function suggest(q: Query): Promise<Suggestion[]> {
  const open = await q(
    `select s.id, s.account, s.date::text as day, s.description, s.amount_kobo, a.name as bank, h.account as hint
     from ops.statement_lines s join ops.accounts a on a.code = s.account
     left join ops.offline_hints h on h.statement_id = s.id
     where s.journal_line_id is null order by s.date, s.created_at, s.id limit 300`,
  );
  const past = new Map<string, string>();
  for (const p of await q(
    `select s.description, sign(s.amount_kobo)::int as way, min(o.account) as account
     from ops.statement_lines s join ops.journal_lines l on l.id = s.journal_line_id
     join ops.journal_entries e on e.id = l.entry_id and e.source_type = 'manual'
     join ops.journal_lines o on o.entry_id = e.id and o.id <> l.id
     join ops.accounts a on a.code = o.account and a.active
     where not exists (select 1 from ops.journal_entries r where r.reverses = e.id)
     group by s.id having count(*) = 1 order by s.created_at`,
  )) if (gist(p.description)) past.set(`${p.way} ${gist(p.description)}`, p.account);
  const owed = [
    ...(await owing(q)).map((o) => ({ id: o.id, name: o.customer_name, number: o.number, owed: o.owed })),
    ...(await unpaidOrders(q)),
  ];
  const bills = await q(
    "select id, number, supplier, amount_kobo from ops.bills where paid_on is null and voided_at is null order by coalesce(due_on, billed_on)",
  );
  const active = new Set((await chart(q)).map((a) => a.code as string));
  const used = new Set<string>();
  const list: Suggestion[] = [];
  for (const s of open) {
    const amount = Number(s.amount_kobo);
    const words = s.description.toLowerCase();
    const own: (Choice & { why: string; sure: boolean })[] = [];
    for (const e of await candidates(q, s.account, amount, s.day)) {
      own.push({ value: `match:${e.id}`, label: `Already in the books: ${e.number}, ${e.memo}`, why: "Already in the books", sure: true });
    }
    const named = (name: string) => name.toLowerCase().split(/\s+/).some((w) => w.length > 2 && words.includes(w));
    if (amount > 0) {
      for (const o of owed.filter((x) => x.owed === amount)) {
        own.push({ value: `order:${o.id}`, label: `Payment for ${o.number}, ${o.name}`, why: `${o.name} owes exactly this`, sure: named(o.name) });
      }
    } else {
      for (const b of bills.filter((x) => Number(x.amount_kobo) === -amount)) {
        own.push({ value: `bill:${b.id}`, label: `Payment of ${b.number}, ${b.supplier}`, why: `Same amount as the bill from ${b.supplier}`, sure: named(b.supplier) });
      }
    }
    const free = own.filter((c) => !used.has(c.value));
    const pick = free.find((c) => c.sure) ?? (free.length === 1 ? free[0] : undefined);
    const before = past.get(`${Math.sign(amount)} ${gist(s.description)}`);
    const said = byWords(s.description, amount < 0 ? "out" : "in");
    let [value, why, guess] = ["", "", false];
    if (pick?.sure) [value, why] = [pick.value, pick.why];
    else if (before && before !== s.account) [value, why] = [`account:${before}`, "Recorded this way before"];
    else if (amount < 0 && CHARGE.test(s.description)) [value, why] = ["account:6050", "Bank charge"];
    else if (pick) [value, why, guess] = [pick.value, pick.why, true];
    // Lines that the word list explains are never sent to the AI, so a hint on one came from the person.
    else if (said && active.has(said.code) && (!s.hint || s.hint === "ask")) [value, why, guess] = [`account:${said.code}`, `It says “${said.word}”`, true];
    else if (s.hint === "ask") why = "Needs you: the assistant could not tell";
    else if (s.hint) [value, why, guess] = [`account:${s.hint}`, "The assistant's guess", true];
    if (/^(match|order|bill):/.test(value)) used.add(value);
    list.push({ id: s.id, day: s.day, description: s.description, amount, bank: s.bank, value, why, guess, own: own.map(({ value, label }) => ({ value, label })) });
  }
  return list;
}

/** Approved orders that are waiting for their first payment, or the rest of it. */
async function unpaidOrders(q: Query) {
  const rows = await q(
    `select o.id, o.number, o.customer_name as name, d.content,
            (select coalesce(sum(amount_kobo), 0) from ops.payments p where p.order_id = o.id and p.voided_at is null) as paid
     from ops.orders o join lateral (select content from ops.documents d where d.order_id = o.id and d.kind = 'item_list'
       and d.status = 'approved' order by version desc limit 1) d on true
     where o.released_at is null and o.status not in ('cancelled','item_list_review') and o.refund_request is null`,
  );
  return rows
    .map((r) => ({ id: r.id as string, number: r.number as string, name: r.name as string, owed: (JSON.parse(r.content).total as number) - Number(r.paid) }))
    .filter((o) => o.owed > 0);
}

/** Accounts a bank line can be put under. Customers' debts and bills have their own choices. */
export async function accountChoices(q: Query) {
  const type: Record<string, string> = { expense: "Spending", revenue: "Income", asset: "Things we own", liability: "Money we owe", equity: "Owners" };
  return (await chart(q))
    .filter((a) => !["1100", "2000", "3100"].includes(a.code))
    .map((a) => ({ value: `account:${a.code}`, code: a.code, name: a.name, label: a.name, group: a.is_bank ? "Between our own accounts" : type[a.type] }));
}

const HELP: Record<string, string> = {
  "1200": "goods bought to sell: fish, stockfish, food, shipments, customs and clearing", "2100": "a customer paying before any order",
  "3000": "money the owners or directors put in or take out", "4000": "a customer buying goods", "4900": "interest, refunds and any other income",
  "6000": "shop, office or warehouse rent", "6010": "staff pay, wages, salary, allowance", "6020": "fuel for vehicles, dispatch riders, haulage, waybill, transport fares",
  "6030": "electricity, diesel for the generator, water, internet, airtime, data", "6040": "stationery, printing, cleaning, repairs, software",
  "6050": "fees taken by the bank", "6060": "commission paid to our own sellers", "6070": "tax, levies and permits paid to government", "6090": "a cost that fits nowhere else",
};

/** Asks the AI about lines nothing else could explain. Keeps the answers, so it is asked once. */
export async function guess(q: Query, ids: string[]) {
  const lines = await q(
    `select s.id, s.account, s.description, s.amount_kobo from ops.statement_lines s
     where s.id::text = any($1) and s.journal_line_id is null limit 8`, [ids],
  );
  if (!lines.length) return;
  const accounts = (await accountChoices(q)).filter((a) => a.code !== "2200");
  const schema = {
    type: "object", required: lines.map((_, i) => String(i + 1)), additionalProperties: false,
    properties: Object.fromEntries(lines.map((l, i) => [String(i + 1), { type: "string", enum: [...accounts.map((a) => a.code).filter((c) => c !== l.account), "ask"] }])),
  };
  const system = `You sort bank statement lines for a food trading company in Lagos, Nigeria. Give each line the code it belongs to. Use every word that says what was bought or who was paid. Answer "ask" only when a line has nothing but a person's name, numbers or bank words. Never guess from a person's name.
Codes:
${accounts.map((a) => `${a.code} ${a.name}${HELP[a.code] ? `: ${HELP[a.code]}` : ""}`).join("\n")}
ask: not clear
Examples:
money out: NIP TRF SECURITY GUARD NOVEMBER -> 6010
money out: TRF CHINEDU OKAFOR 00012345 -> ask
money out: GLO DATA TOPUP -> 6030
money out: POS TYRE AND VULCANIZER -> 6020
money in: NIP FROM FATIMA BELLO -> ask
money in: PAYMENT FOR STOCKFISH FATIMA -> 4000`;
  const message = lines.map((l, i) => `${i + 1}. ${Number(l.amount_kobo) < 0 ? "money out" : "money in"}: ${l.description.slice(0, 120)}`).join("\n");
  const answer = await ask<Record<string, string>>(system, message, schema, 12 * lines.length + 20);
  for (const [i, l] of lines.entries()) {
    const code = answer[String(i + 1)];
    if (code !== "ask" && !accounts.some((a) => a.code === code)) continue;
    await q("insert into ops.offline_hints values ($1,$2) on conflict (statement_id) do update set account = excluded.account", [l.id, code]);
  }
}

type Log = Parameters<typeof finance>[4];
/** Records one approved line. */
export async function recordLine(
  database: Database, user: User, id: string, value: string, memo: string, log: Log,
  from = { ip: "office computer", agent: "Rick Books" },
) {
  const [kind, target] = [value.slice(0, value.indexOf(":")), value.slice(value.indexOf(":") + 1)];
  if (kind === "match") return finance(database, user, "match", { statement_id: id, journal_line_id: target }, log);
  if (kind === "bill") return finance(database, user, "explain", { statement_id: id, bill_id: target }, log);
  if (kind === "account") return finance(database, user, "explain", { statement_id: id, account: target, memo }, log);
  if (kind !== "order") return refuse("Choose what this line was for.");

  const [line] = await database.query(
    "select *, date::text as day from ops.statement_lines where id::text = $1 and journal_line_id is null", [id],
  );
  if (!line) return refuse("That bank line has already been recorded.");
  const reference = line.description.match(/\d{8,}/)?.[0] ?? `BANK-${id.slice(0, 8)}`;
  await act(database, user, target, "record_payment",
    { amount: (Number(line.amount_kobo) / 100).toFixed(2), method: "transfer", reference, paid_on: line.day, account: line.account }, from);
  const [order] = await database.query("select number, status from ops.orders where id::text = $1", [target]);
  // The money reaches the books when the payment is confirmed.
  if (order.status === "items_approved") await act(database, user, target, "confirm_payment", {}, from);
  const entry = (await database.query(
    `select l.id from ops.journal_lines l join ops.journal_entries e on e.id = l.entry_id
     where e.source_id = $1 and e.source_type = 'payment' and l.account = $2 and l.debit = $3 order by l.id desc limit 1`,
    [target, line.account, line.amount_kobo],
  ))[0];
  if (!entry) return refuse(`The payment is on ${order.number}. Confirm it there to bring it into the books.`);
  return finance(database, user, "match", { statement_id: id, journal_line_id: String(entry.id) }, log);
}

// ---------- being told and being asked ----------

/** "20k", "1.5m" and "₦20,000.50" as kobo. Dates are taken out first. */
export function amountIn(text: string): number | null {
  for (const m of text.matchAll(/(?:₦|\bN|\bNGN\s*)?\b(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d+)?)\s*(k|thousand|m|million)?\b/gi)) {
    const size = /^k|^t/i.test(m[2] ?? "") ? 1000 : /^m/i.test(m[2] ?? "") ? 1_000_000 : 1;
    const kobo = size === 1 ? parseNaira(m[1]) : Math.round(Number(m[1].replaceAll(",", "")) * size * 100);
    if (kobo && kobo >= 1000) return kobo;
  }
  return null;
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_IN = /\b(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:,?\s+\d{4})?)\b/i;
const shift = (day: string, days: number) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

/** The day a message talks about, or today. */
export function dayIn(text: string, now = today()): { on: string; rest: string } {
  const found = text.match(DAY_IN)?.[0];
  if (found) {
    let words = found.replace(/(\d)(st|nd|rd|th)/i, "$1").replace(/\bof\s+/i, "");
    if (/[a-z]$/i.test(words)) words += ` ${now.slice(0, 4)}`;
    let on = readDay(words)?.on;
    if (on && on > now && !/\d{4}/.test(found)) on = `${Number(on.slice(0, 4)) - 1}${on.slice(4)}`;
    if (on) return { on, rest: text.replace(found, " ") };
  }
  if (/\byesterday\b/i.test(text)) return { on: shift(now, -1), rest: text };
  return { on: now, rest: text };
}

/** The dates a question is about, read from its own words. */
export function periodIn(text: string, now = today()): { from: string; to: string; name: string } {
  const [year, month] = [Number(now.slice(0, 4)), Number(now.slice(5, 7))];
  const whole = (y: number, m: number) => ({
    from: new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10),
    to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10), name: `in ${MONTHS[(m + 11) % 12]} ${m < 1 ? y - 1 : y}`,
  });
  if (DAY_IN.test(text) || /\byesterday\b|\btoday\b/i.test(text)) {
    const { on } = dayIn(text, now);
    return { from: on, to: on, name: `on ${on}` };
  }
  if (/\bthis week\b/i.test(text)) {
    const from = shift(now, -((new Date(`${now}T00:00:00Z`).getUTCDay() + 6) % 7));
    return { from, to: now, name: "this week" };
  }
  if (/\blast month\b/i.test(text)) return whole(year, month - 1);
  if (/\blast year\b/i.test(text)) return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31`, name: `in ${year - 1}` };
  if (/\bthis month\b/i.test(text)) return { ...whole(year, month), to: now, name: "this month" };
  const words = text.toLowerCase();
  const named = MONTHS.findIndex((m) => new RegExp(`\\b${m === "May" ? "(in|for|of|since) may" : `(${m}|${m.slice(0, 3)})`}\\b`, "i").test(words));
  const said = text.match(/\b(20\d\d)\b/)?.[1];
  if (named >= 0) return whole(said ? Number(said) : named + 1 > month ? year - 1 : year, named + 1);
  if (said) return { from: `${said}-01-01`, to: `${said}-12-31`, name: `in ${said}` };
  return { from: `${year}-01-01`, to: now, name: "this year so far" };
}

export type Reply =
  | { kind: "say"; text: string; link?: string }
  | { kind: "sort"; text: string; ids: string[]; value: string }
  | { kind: "entry"; text: string; date: string; memo: string; amount: number; debit: Choice; credit: Choice };

type Understood = { do: string; account: string; paid_with: string; words: string };

export async function understand(q: Query, message: string): Promise<Reply> {
  const accounts = await accountChoices(q);
  const banks = (await chart(q)).filter((a) => a.is_bank);
  const schema = {
    type: "object", additionalProperties: false, required: ["do", "words", "account", "paid_with"],
    properties: {
      do: { type: "string", enum: ["sort_lines", "record_spending", "record_income", "ask_total", "ask_name", "ask_profit", "ask_cash", "ask_customers_owe", "ask_bills", "other"] },
      words: { type: "string", maxLength: 60 },
      account: { type: "string", enum: [...accounts.map((a) => a.code), "none"] },
      paid_with: { type: "string", enum: [...banks.map((b) => b.code), "none"] },
    },
  };
  const system = `You help a food trading company in Lagos keep its books. Work out what the person wants. Do not do any sums.
do:
sort_lines = they explain what a payment on the bank statement was for, or say all payments with some name are for something. words = the name or word to look for on the statement.
record_spending = they spent or paid money and want it recorded, with an amount. words = short description.
record_income = they received money and want it recorded, with an amount. words = short description.
ask_total = they ask how much was spent or earned on a kind of thing. account = that kind.
ask_name = they ask how much went to or came from a named person or company. words = the name.
ask_profit = profit or loss. ask_cash = money in bank or cash. ask_customers_owe = who owes us. ask_bills = what we owe.
other = anything else.
account codes:
${accounts.map((a) => `${a.code} ${a.name}${HELP[a.code] ? `: ${HELP[a.code]}` : ""}`).join("\n")}
paid_with: ${banks.map((b) => `${b.code} ${b.name}`).join(", ")}. Use none if they do not say.
Examples:
"The transfers to Musa are for diesel" {"do":"sort_lines","words":"Musa","account":"6030","paid_with":"none"}
"I paid 15k cash for a dispatch rider" {"do":"record_spending","words":"Dispatch rider","account":"6020","paid_with":"1000"}
"How much did we spend on rent in March?" {"do":"ask_total","words":"rent","account":"6000","paid_with":"none"}
"How much have we paid Chidi?" {"do":"ask_name","words":"Chidi","account":"none","paid_with":"none"}`;
  return reply(q, message, await ask<Understood>(system, message, schema, 80), accounts, banks);
}

/** Turns what the AI understood into something checked against the message and the books. */
export async function reply(
  q: Query, message: string, u: Understood, accounts: Awaited<ReturnType<typeof accountChoices>>, banks: Row[],
): Promise<Reply> {
  const said = byWords(message, u.do === "record_income" ? "in" : "out")?.code;
  const account = accounts.find((a) => a.code === said) ?? accounts.find((a) => a.code === u.account);
  const words = u.words.trim();
  const like = `%${words.replace(/[%_\\]/g, "\\$&")}%`;
  const when = periodIn(message);
  switch (u.do) {
    case "sort_lines": {
      if (!account) return { kind: "say", text: "Which kind of income or spending is it? For example: \u201cthe transfers to Musa are for diesel\u201d." };
      // The word must be the person's own, not one the AI made up.
      if (words.length < 2 || !message.toLowerCase().includes(words.toLowerCase())) return { kind: "say", text: "Which word should I look for on the statement?" };
      const ids = (await q("select id from ops.statement_lines where journal_line_id is null and description ilike $1", [like])).map((r) => r.id as string);
      if (!ids.length) return { kind: "say", text: `No unrecorded bank line has \u201c${words}\u201d in it.` };
      for (const id of ids) await q("insert into ops.offline_hints values ($1,$2) on conflict (statement_id) do update set account = excluded.account", [id, account.code]);
      return { kind: "sort", ids, value: account.value, text: `I put ${ids.length === 1 ? "1 line" : `${ids.length} lines`} with \u201c${words}\u201d under ${account.name}. Check them, then press Record.` };
    }
    case "record_spending":
    case "record_income": {
      const { on, rest } = dayIn(message);
      const amount = amountIn(rest);
      // "Oluwaseun is salary" is about lines already on the statement, not a new payment.
      const about = !amount && account && message.match(/^(?:all )?(?:the )?(?:(?:transfers?|payments?) (?:to|from) )?(.{2,60}?) (?:is|are|was|were) /i)?.[1];
      if (about) return reply(q, message, { ...u, do: "sort_lines", words: about }, accounts, banks);
      if (!amount) return { kind: "say", text: "How much was it? Say it with the amount, for example: \u201cpaid 20,000 cash for fuel yesterday\u201d." };
      if (!account) return { kind: "say", text: "What was it for?" };
      if (on > today()) return { kind: "say", text: "That date is in the future." };
      const bank = banks.find((b) => b.code === u.paid_with) ?? banks.find((b) => (/\bcash\b/i.test(message) ? b.code === "1000" : b.code !== "1000")) ?? banks[0];
      if (bank.code === account.code) return { kind: "say", text: "Which account did the money move between?" };
      const money = { value: bank.code as string, label: bank.name as string };
      const other = { value: account.code, label: account.name };
      const out = u.do === "record_spending";
      return {
        kind: "entry", date: on, amount, memo: words || account.name, debit: out ? other : money, credit: out ? money : other,
        text: "Is this right? Nothing is recorded until you press Record.",
      };
    }
    case "ask_total": {
      if (!account) return { kind: "say", text: "Which kind of income or spending do you mean?" };
      const [row] = await q(
        `select coalesce(sum(l.debit - l.credit), 0) as n from ops.journal_lines l join ops.journal_entries e on e.id = l.entry_id
         where l.account = $1 and e.date between $2::date and $3::date`, [account.code, when.from, when.to],
      );
      const out = /^[156]/.test(account.code);
      return { kind: "say", text: `${account.name} ${when.name}: ${naira(out ? Number(row.n) : -Number(row.n))}.`, link: `/staff/finance/journal?account=${account.code}` };
    }
    case "ask_name": {
      if (words.length < 2 || !message.toLowerCase().includes(words.toLowerCase())) return { kind: "say", text: "Whose name should I look for?" };
      const [row] = await q(
        `select coalesce(sum(l.credit), 0) as paid, coalesce(sum(l.debit), 0) as got from ops.journal_lines l
         join ops.journal_entries e on e.id = l.entry_id join ops.accounts a on a.code = l.account and a.is_bank
         where e.date between $2::date and $3::date and (e.memo ilike $1
           or exists (select 1 from ops.statement_lines s where s.journal_line_id = l.id and s.description ilike $1))`,
        [like, when.from, when.to],
      );
      return { kind: "say", text: `\u201c${words}\u201d ${when.name}: we paid out ${naira(Number(row.paid))} and received ${naira(Number(row.got))}. This counts only what is recorded in the books.` };
    }
    case "ask_profit": {
      const report = await REPORTS["profit-loss"].run(q, when);
      const profit = report.totals![1] as number;
      return { kind: "say", text: `${profit < 0 ? "Loss" : "Profit"} ${when.name}: ${naira(Math.abs(profit))}.`, link: `/staff/finance/report?name=profit-loss&from=${when.from}&to=${when.to}` };
    }
    case "ask_cash":
      return { kind: "say", text: `${banks.map((b) => `${b.name}: ${naira(b.balance)}`).join(". ")}. This is what the books say.` };
    case "ask_customers_owe":
    case "ask_bills": {
      const name = u.do === "ask_bills" ? "payables" : "receivables";
      const report = await REPORTS[name].run(q, when);
      const total = report.totals!.at(-1) as number;
      const top = report.rows.slice(0, 5).map((r) => `${r[0]} ${naira(r.at(-1) as number)}`).join(", ");
      return { kind: "say", text: `${u.do === "ask_bills" ? "We owe" : "Customers owe us"} ${naira(total)}${top && `: ${top}`}.`, link: `/staff/finance/report?name=${name}` };
    }
    default:
      return { kind: "say", text: "I can sort bank lines, record money spent or received, and tell you what the books say. For example: \u201cthe transfers to Musa are for diesel\u201d, \u201cpaid 20,000 cash for fuel yesterday\u201d or \u201chow much did we spend on transport last month?\u201d" };
  }
}

/** The bank's own figure beside ours, for each account a statement was added to. */
export async function compare(q: Query) {
  const saved = (await q("select value from ops.offline_state where key = 'statements'"))[0]?.value as
    | Record<string, { to: string; opening: number | null; closing: number | null; from: string }> | undefined;
  const list = [];
  for (const [code, s] of Object.entries(saved ?? {})) {
    if (s.closing === null) continue;
    const [row] = await q(
      `select a.name, coalesce((select sum(l.debit - l.credit) from ops.journal_lines l join ops.journal_entries e on e.id = l.entry_id
         where l.account = a.code and e.date <= $2::date), 0) as ours,
         not exists (select 1 from ops.journal_lines l join ops.journal_entries e on e.id = l.entry_id
           where l.account = a.code and e.date < $3::date) as fresh,
         (select count(*)::int from ops.statement_lines x where x.account = a.code and x.journal_line_id is null and x.date <= $2::date) as open
       from ops.accounts a where a.code = $1`, [code, s.to, s.from],
    );
    list.push({ code, name: row.name as string, ...s, closing: s.closing, ours: Number(row.ours), fresh: row.fresh as boolean, open: row.open as number, before: shift(s.from, -1) });
  }
  return list;
}

