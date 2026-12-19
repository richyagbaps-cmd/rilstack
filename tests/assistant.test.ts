import assert from "node:assert/strict";
import { before, test } from "node:test";
import { accountChoices, amountIn, byWords, dayIn, gist, periodIn, recordLine, reply, suggest } from "../src/lib/assistant.ts";
import { openLocal, type Database, type Row } from "../src/lib/db.ts";
import { chart, finance } from "../src/lib/finance.ts";
import { prepareOffline } from "../src/lib/offline.ts";
import { today, type User } from "../src/lib/rules.ts";
import { act, createOrder, getOrder } from "../src/lib/workflow.ts";

let database: Database;
let user: User;
const quiet = async () => {};
const book = (action: string, input: Record<string, string>) => finance(database, user, action, input, quiet);
const lines = async () => new Map((await suggest(database.query)).map((s) => [s.description, s]));
const total = async (account: string) =>
  Number((await database.query("select coalesce(sum(debit - credit),0) as n from ops.journal_lines where account = $1", [account]))[0].n);

before(async () => {
  database = await openLocal();
  await prepareOffline(database);
  [user] = (await database.query(
    "insert into ops.users (name, email, role, password_hash) values ('Ngozi','d@test.local','director','-') returning id, name, email, role")) as User[];
});

test("amounts come from the person's own words", () => {
  assert.deepEqual(
    ["paid 20,000 for fuel", "₦1,250.50 rent", "20k to Musa", "1.5m stock", "15 thousand naira", "fuel"].map(amountIn),
    [2000000, 125050, 2000000, 150000000, 1500000, null]);
});

test("days and periods come from the person's own words", () => {
  const now = "2026-03-10";
  assert.equal(dayIn("paid yesterday", now).on, "2026-03-09");
  assert.equal(dayIn("paid 5,000 on 3rd March", now).on, "2026-03-03");
  assert.equal(dayIn("paid 5,000 on 12 December", now).on, "2025-12-12");
  assert.equal(amountIn(dayIn("on 03/02/2026 paid 5,000", now).rest), 500000);
  assert.equal(dayIn("paid 5,000", now).on, now);
  const p = (text: string) => { const { from, to } = periodIn(text, now); return `${from} ${to}`; };
  assert.equal(p("fuel last month"), "2026-02-01 2026-02-28");
  assert.equal(p("rent in november"), "2025-11-01 2025-11-30");
  assert.equal(p("rent in January 2025"), "2025-01-01 2025-01-31");
  assert.equal(p("sales in 2025"), "2025-01-01 2025-12-31");
  assert.equal(p("how much may we spend"), "2026-01-01 2026-03-10");
  assert.equal(p("this week"), "2026-03-09 2026-03-10");
});

test("the words that matter are kept and bank references dropped", () => {
  assert.equal(gist("NIP/TRF/000123456/MUSA IBRAHIM DIESEL"), gist("NIP TRF 99887766 MUSA IBRAHIM DIESEL"));
});

test("plain words say what a line was for, unless they disagree", () => {
  assert.equal(byWords("POS SALARY NOVEMBER BLESSING", "out")?.code, "6010");
  assert.equal(byWords("DIESEL FOR GENERATOR", "out")?.code, "6030");
  assert.equal(byWords("diesel for delivery van", "out"), null);
  assert.equal(byWords("CREDIT INTEREST", "in")?.code, "4900");
  assert.equal(byWords("INTEREST ON LOAN", "out"), null);
  assert.equal(byWords("TRF ADEBAYO KOLA", "out"), null);
  assert.equal(byWords("CURRENT ACCOUNT TRF", "out"), null);
});

test("sure lines are recognised, the rest wait for a person", async () => {
  const day = today();
  await book("add_bill", { supplier: "Okota Landlord", category: "6000", amount: "50,000", billed_on: day });
  const id = await createOrder(database, user, {
    customer_name: "Ada Foods", customer_phone: "0803", fulfilment: "pickup", address: "", notes: "",
    items: JSON.stringify([{ product: "Rice", quantity: "2", unit: "bags", price: "45,000" }]),
  });
  await act(database, user, id, "accept_items", { customer_name: "Ada Foods", customer_phone: "0803", fulfilment: "pickup", address: "", notes: "", items: JSON.stringify([{ product: "Rice", quantity: "2", unit: "bags", price: "45,000" }]) });
  const doc = (await getOrder(database, user, id))!.docs.at(-1)!;
  await act(database, user, id, "approve", { document_id: doc.id, hash: doc.hash });

  const statement = [
    ["NIP FROM ADA FOODS 00012345678", "90,000.00"], ["TRF OKOTA LANDLORD MARCH", "-50,000.00"], ["SMS ALERT CHARGE", "-52.50"],
    ["MUSA IBRAHIM DIESEL 111", "-25,000.00"], ["MUSA IBRAHIM DIESEL 222", "-30,000.00"], ["CHIDI OBI", "-7,000.00"],
  ];
  await book("import_statement", { account: "1010", lines: statement.map(([d, a]) => `${day}\t${d}\t${a}`).join("\n") });
  let found = await lines();
  assert.match(found.get("NIP FROM ADA FOODS 00012345678")!.value, /^order:/);
  assert.match(found.get("TRF OKOTA LANDLORD MARCH")!.value, /^bill:/);
  assert.equal(found.get("SMS ALERT CHARGE")!.value, "account:6050");
  assert.equal(found.get("CHIDI OBI")!.value, "");

  const record = (name: string, value?: string) => {
    const l = found.get(name)!;
    return recordLine(database, user, l.id, value ?? l.value, name, quiet);
  };
  await record("NIP FROM ADA FOODS 00012345678");
  assert.equal((await getOrder(database, user, id))!.order.status, "payment_confirmed");
  await record("TRF OKOTA LANDLORD MARCH");
  await record("SMS ALERT CHARGE");
  await record("MUSA IBRAHIM DIESEL 111", "account:6030");
  await assert.rejects(record("MUSA IBRAHIM DIESEL 111", "account:6030"), /already been recorded/);

  found = await lines();
  assert.equal(found.size, 2);
  assert.deepEqual([found.get("MUSA IBRAHIM DIESEL 222")!.value, found.get("MUSA IBRAHIM DIESEL 222")!.why], ["account:6030", "Recorded this way before"]);
  assert.equal(await total("1010"), 9000000 - 5000000 - 5250 - 2500000);
  assert.equal(await total("2000"), 0);
});

test("what the AI understood is checked against the message and the books", async () => {
  const [accounts, banks] = [await accountChoices(database.query), (await chart(database.query)).filter((a) => a.is_bank)];
  const say = (message: string, u: Partial<Row>) =>
    reply(database.query, message, { do: "other", words: "", account: "none", paid_with: "none", ...u } as never, accounts, banks);
  const entry = await say("paid 20k cash for fuel yesterday", { do: "record_spending", words: "Fuel", account: "6020" });
  assert.ok(entry.kind === "entry");
  assert.deepEqual([entry.amount, entry.credit.value, entry.debit.value], [2000000, "1000", "6020"]);
  assert.match((await say("paid for fuel", { do: "record_spending", words: "Fuel", account: "6020" })).text, /How much/);
  const sorted = await say("Chidi is for repairs", { do: "sort_lines", words: "Chidi", account: "6040" });
  assert.ok(sorted.kind === "sort" && sorted.ids.length === 1);
  assert.equal((await lines()).get("CHIDI OBI")!.value, "account:6040");
  assert.match((await say("that one is for repairs", { do: "sort_lines", words: "Bola", account: "6040" })).text, /Which word/);
  assert.match((await say("how much on electricity and diesel this year", { do: "ask_total", account: "6030" })).text, /₦25,000\.00/);
  assert.match((await say("how much have we paid Musa", { do: "ask_name", words: "Musa" })).text, /paid out ₦25,000\.00/);
  assert.match((await say("what do we owe", { do: "ask_bills" })).text, /We owe ₦0\.00/);
});
