// node scripts/backup.ts save <folder>     copy every record into one compressed file
// node scripts/backup.ts restore <file>    put a copy into an EMPTY database
// node scripts/backup.ts verify <folder>   once a month, restore the newest copy into a scratch database and report
// Needs ORDERS_DATABASE_URL. Both need the tables from db/schema.sql.
import { mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { loadCopy, takeCopy, type Copy } from "../src/lib/copy.ts";
import { openLocal, openPostgres, schema } from "../src/lib/db.ts";

const KEEP_DAYS = 30;

async function save(folder: string) {
  const database = await openPostgres(process.env.ORDERS_DATABASE_URL!);
  const copy = await database.tx(async (q) => {
    // Every table as it was at one single moment.
    await q("set transaction isolation level repeatable read, read only");
    return takeCopy(q);
  });
  mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `rick-backup-${copy.saved_at.slice(0, 10)}.json.gz`);
  writeFileSync(`${file}.part`, gzipSync(JSON.stringify(copy)));
  // Read it back before trusting it, and only then replace an older copy of the same day.
  const check = JSON.parse(gunzipSync(readFileSync(`${file}.part`)).toString()) as Copy;
  for (const [table, rows] of Object.entries(copy.tables)) {
    if (check.tables[table]?.length !== rows.length) throw new Error(`The copy of ${table} is incomplete.`);
  }
  renameSync(`${file}.part`, file);

  // Keep the last 30 days, and the first copy of every month for good.
  const files = readdirSync(folder).filter((f) => /^rick-backup-\d{4}-\d\d-\d\d\.json\.gz$/.test(f)).sort();
  const firsts = new Set(files.filter((f, i) => f.slice(12, 19) !== files[i - 1]?.slice(12, 19)));
  for (const old of files.slice(0, -KEEP_DAYS)) if (!firsts.has(old)) unlinkSync(path.join(folder, old));

  await database.query(
    `insert into ops.settings (key, value) values ('backup', jsonb_build_object('at', now()))
     on conflict (key) do update set value = excluded.value`,
  );
  const total = Object.values(copy.tables).reduce((sum, rows) => sum + rows.length, 0);
  console.log(`Saved ${total} records to ${file}`);
}

async function restore(file: string) {
  const copy = JSON.parse(gunzipSync(readFileSync(file)).toString()) as Copy;
  const database = await openPostgres(process.env.ORDERS_DATABASE_URL!);
  await database.exec(schema());
  await database.tx(async (q) => {
    for (const table of ["users", "orders", "journal_entries"]) {
      if ((await q(`select 1 from ops.${table} limit 1`)).length) {
        throw new Error("This database already has records. Restore into an empty one.");
      }
    }
    await loadCopy(q, copy);
  });
  console.log(`Restored the copy from ${copy.saved_at}. Everyone must set up their phone again.`);
}

/**
 * An untested backup is not a backup. Once every 28 days the newest copy is restored into an empty
 * scratch database on this computer, every table is counted, and the result goes to the director.
 */
async function verify(folder: string, force = false) {
  const live = await openPostgres(process.env.ORDERS_DATABASE_URL!);
  const [last] = await live.query("select (value->>'at')::timestamptz > now() - interval '28 days' as recent from ops.settings where key = 'backup_check'");
  if (last?.recent && !force) return console.log("Restore test done within 28 days; skipped.");
  const files = readdirSync(folder).filter((f) => /^rick-backup-\d{4}-\d\d-\d\d\.json\.gz$/.test(f)).sort();
  const file = files.at(-1);
  let result: { ok: boolean; file: string; records: number; problem?: string };
  try {
    if (!file) throw new Error("No backup file was found.");
    const copy = JSON.parse(gunzipSync(readFileSync(path.join(folder, file))).toString()) as Copy;
    const scratch = await openLocal();
    await scratch.tx((q) => loadCopy(q, copy));
    let records = 0;
    for (const [table, rows] of Object.entries(copy.tables)) {
      const [{ n }] = await scratch.query(`select count(*)::int as n from ops."${table}"`);
      if (n !== rows.length) throw new Error(`${table}: ${n} of ${rows.length} records came back.`);
      records += n;
    }
    await scratch.close?.();
    result = { ok: true, file, records };
  } catch (error) {
    result = { ok: false, file: file ?? "", records: 0, problem: (error as Error).message.slice(0, 300) };
  }
  await live.query(
    `insert into ops.settings (key, value) values ('backup_check', jsonb_build_object('at', now()) || $1::jsonb)
     on conflict (key) do update set value = excluded.value`,
    [JSON.stringify(result)],
  );
  console.log(result.ok ? `Restore test passed: ${result.records} records from ${file}` : `RESTORE TEST FAILED: ${result.problem}`);
  if (!result.ok) process.exitCode = 1;
}

const [command, target] = process.argv.slice(2);
if (!process.env.ORDERS_DATABASE_URL) throw new Error("Set ORDERS_DATABASE_URL first.");
if (command === "save" && target) await save(target);
else if (command === "restore" && target) await restore(target);
else if (command === "verify" && target) await verify(target, process.argv.includes("--now"));
else console.log("Usage: save <folder> | restore <file>");
process.exit(0);
