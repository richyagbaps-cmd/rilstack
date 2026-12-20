// node scripts/demo-year.ts private/demo-2026.json
// Replaces the demo year with the rows in a private file. It touches no other table.
// Needs ORDERS_DATABASE_URL.
import { readFileSync } from "node:fs";
import { openPostgres } from "../src/lib/db.ts";
import { KINDS, type PracticeRow } from "../src/lib/practice.ts";

const rows = JSON.parse(readFileSync(process.argv[2], "utf8")) as PracticeRow[];
// Every line says DEMO, so a copy or a screenshot of one can't pass for a real record.
if (!rows.length || rows.some((r) => !r.title.startsWith("DEMO ") || !Object.hasOwn(KINDS, r.kind))) throw new Error("These are not demo rows.");
const database = await openPostgres(process.env.ORDERS_DATABASE_URL!);
const [now] = await database.tx(async (q) => {
  await q("delete from ops.practice_log");
  await q(
    `insert into ops.practice_log (day, kind, title, details, money_in, money_out, kilos)
     select day, kind, title, details, money_in * 100, money_out * 100, kilos
     from jsonb_to_recordset($1::jsonb) as x(day date, kind text, title text, details text, money_in bigint, money_out bigint, kilos numeric)`,
    [JSON.stringify(rows)],
  );
  return q("select count(*) as rows, sum(money_in) / 100 as money_in, sum(money_out) / 100 as money_out, sum(kilos) as kilos, min(day)::text as first, max(day)::text as last from ops.practice_log");
});
console.log("Demo year loaded:", now);
process.exit(0);
