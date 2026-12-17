// node scripts/backup.ts save <folder>     copy every record into one compressed file
// node scripts/backup.ts restore <file>    put a copy into an EMPTY database
// Needs ORDERS_DATABASE_URL. Both need the tables from db/schema.sql.
import { mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { openPostgres, schema, type Query } from "../src/lib/db.ts";

type Copy = { saved_at: string; tables: Record<string, string[]> };

// Open logins are not worth keeping, and phone keys are left out so that a stolen copy
// cannot be used to log in: after a restore, everyone sets up their phone again.
const SKIP = ["sessions", "throttle"];
const KEEP_DAYS = 30;

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
const tableNames = async (q: Query) =>
  (await q(
    "select table_name from information_schema.tables where table_schema = 'ops' and table_type = 'BASE TABLE' order by 1",
  )).map((r) => r.table_name as string);

async function save(folder: string) {
  const database = await openPostgres(process.env.ORDERS_DATABASE_URL!);
  const copy: Copy = { saved_at: new Date().toISOString(), tables: {} };
  await database.tx(async (q) => {
    // Every table as it was at one single moment.
    await q("set transaction isolation level repeatable read, read only");
    for (const table of await tableNames(q)) {
      if (SKIP.includes(table)) continue;
      const row = table === "users" ? "(to_jsonb(t) - 'totp_secret' - 'recovery_hashes' - 'totp_step')" : "to_jsonb(t)";
      // Kept as text so that no number is ever rounded on the way.
      copy.tables[table] = (await q(`select ${row}::text as row from ops.${quote(table)} t`)).map((r) => r.row);
    }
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
    const known = await tableNames(q);
    const tables = Object.keys(copy.tables);
    const missing = tables.filter((t) => !known.includes(t));
    if (missing.length) throw new Error(`This database has no table for: ${missing.join(", ")}`);
    // Links between tables are taken off and put back, so the order of loading does not matter.
    const links = await q(
      `select conrelid::regclass::text as on_table, conname, pg_get_constraintdef(oid) as definition
       from pg_constraint where contype = 'f' and connamespace = 'ops'::regnamespace`,
    );
    for (const l of links) await q(`alter table ${l.on_table} drop constraint ${quote(l.conname)}`);
    for (const table of tables) {
      const name = `ops.${quote(table)}`;
      await q(`alter table ${name} disable trigger user`);
      await q(`delete from ${name}`);
      const columns = new Set(copy.tables[table].slice(0, 1).flatMap((row) => Object.keys(JSON.parse(row))));
      const list = [...columns].map(quote).join(", ");
      for (let i = 0; i < copy.tables[table].length; i += 500) {
        await q(
          `insert into ${name} (${list}) select ${list} from jsonb_populate_recordset(null::${name}, $1::jsonb)`,
          [`[${copy.tables[table].slice(i, i + 500).join(",")}]`],
        );
      }
      const [{ n }] = await q(`select count(*)::int as n from ${name}`);
      if (n !== copy.tables[table].length) throw new Error(`${table} was not restored completely.`);
      for (const { column_name } of await q(
        `select column_name from information_schema.columns
         where table_schema = 'ops' and table_name = $1 and column_default like 'nextval%'`,
        [table],
      )) {
        await q(
          `select setval(pg_get_serial_sequence($1, $2), coalesce((select max(${quote(column_name)}) from ${name}), 0) + 1, false)`,
          [`ops.${table}`, column_name],
        );
      }
    }
    for (const l of links) {
      await q(`alter table ${l.on_table} add constraint ${quote(l.conname)} ${l.definition}`);
    }
    for (const table of tables) await q(`alter table ops.${quote(table)} enable trigger user`);
  });
  console.log(`Restored the copy from ${copy.saved_at}. Everyone must set up their phone again.`);
}

const [command, target] = process.argv.slice(2);
if (!process.env.ORDERS_DATABASE_URL) throw new Error("Set ORDERS_DATABASE_URL first.");
if (command === "save" && target) await save(target);
else if (command === "restore" && target) await restore(target);
else console.log("Usage: save <folder> | restore <file>");
process.exit(0);
