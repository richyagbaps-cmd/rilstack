import type { Query } from "./db.ts";
import { OFFLINE_IDS } from "./offline.ts";

export type Copy = { saved_at: string; tables: Record<string, string[]> };

// Open logins are not worth keeping, and phone keys are left out so that a stolen copy
// cannot be used to log in: after a restore, everyone sets up their phone again.
const SKIP = ["sessions", "throttle", "password_resets"];

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
const tableNames = async (q: Query) =>
  (await q(
    "select table_name from information_schema.tables where table_schema = 'ops' and table_type = 'BASE TABLE' order by 1",
  )).map((r) => r.table_name as string);

/** Every record. Run it in a transaction that sees one single moment. */
export async function takeCopy(q: Query): Promise<Copy> {
  const copy: Copy = { saved_at: new Date().toISOString(), tables: {} };
  for (const table of await tableNames(q)) {
    if (SKIP.includes(table)) continue;
    const row = table === "users" ? "(to_jsonb(t) - 'totp_secret' - 'recovery_hashes' - 'totp_step')" : "to_jsonb(t)";
    // Kept as text so that no number is ever rounded on the way.
    copy.tables[table] = (await q(`select ${row}::text as row from ops.${quote(table)} t`)).map((r) => r.row);
  }
  return copy;
}

/** Replaces what is in these tables with the copy. Run it in a transaction. */
export async function loadCopy(q: Query, copy: Copy) {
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
        `select setval(pg_get_serial_sequence($1, $2), coalesce((select max(${quote(column_name)}) from ${name} where ${quote(column_name)} < ${OFFLINE_IDS}), 0) + 1, false)`,
        [`ops.${table}`, column_name],
      );
    }
  }
  for (const l of links) {
    await q(`alter table ${l.on_table} add constraint ${quote(l.conname)} ${l.definition}`);
  }
  for (const table of tables) await q(`alter table ops.${quote(table)} enable trigger user`);
}
