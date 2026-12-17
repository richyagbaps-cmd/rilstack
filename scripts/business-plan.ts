// node scripts/business-plan.ts private/plan.json
// Loads the price list, the plan and the practice year. The plan file is private and never in git.
// Needs ORDERS_DATABASE_URL.
import { readFileSync } from "node:fs";
import { openPostgres } from "../src/lib/db.ts";
import { newPrice, planTotals, practiceYear, unitCost, type Plan } from "../src/lib/practice.ts";

const plan = JSON.parse(readFileSync(process.argv[2], "utf8")) as Plan;
const database = await openPostgres(process.env.ORDERS_DATABASE_URL!);
const log = practiceYear(plan);
await database.tx(async (q) => {
  for (const p of plan.products) {
    await q(
      `insert into ops.products (name, unit, description, price_kobo, unit_kg, cost_kobo, public_visible)
       values ($1,$2,$3,$4,$5,$6,true)
       on conflict (lower(name)) do update set unit = excluded.unit, description = excluded.description,
         price_kobo = excluded.price_kobo, unit_kg = excluded.unit_kg, cost_kobo = excluded.cost_kobo, public_visible = true`,
      [p.name, p.unit, p.description, newPrice(plan, p) * 100, p.kg, unitCost(p) * 100],
    );
  }
  await q(
    "insert into ops.settings (key, value) values ('plan', $1::jsonb) on conflict (key) do update set value = excluded.value",
    [JSON.stringify(plan)],
  );
  await q("delete from ops.practice_log");
  await q(
    `insert into ops.practice_log (day, kind, title, details, money_in, money_out, kilos)
     select day, kind, title, details, money_in * 100, money_out * 100, kilos
     from jsonb_to_recordset($1::jsonb) as x(day date, kind text, title text, details text, money_in bigint, money_out bigint, kilos numeric)`,
    [JSON.stringify(log)],
  );
});
console.log(`${plan.products.length} products and ${log.length} practice records loaded for ${plan.year}.`);
if (process.argv.includes("--totals")) console.log(planTotals(plan));
process.exit(0);
