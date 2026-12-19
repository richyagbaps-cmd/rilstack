import type { Database, Query } from "./db.ts";

/** The folder with this computer's own copy of the books, when the app runs offline. */
export const offlineFolder = () => (process.env.VERCEL ? undefined : process.env.RICK_OFFLINE);
export const isOffline = () => !!offlineFolder();

/** Rows made offline are numbered from here, so they never clash with rows made online. */
export const OFFLINE_IDS = 1_000_000_000_000;

/** What can be changed offline and sent to the live books. */
export const WATCHED = [
  "accounts", "bills", "closed_periods", "commission_entries", "commission_payouts", "counters", "documents", "events", "journal_entries", "journal_lines",
  "ledger_queries", "orders", "payments", "products", "refunds", "saved_reports", "security_log", "settings", "signatures", "statement_imports", "statement_lines",
];

// Only ever in the offline copy. Every change is noted, in order, until it has been sent to the live books.
const TABLES = `
create table if not exists ops.offline_changes (
  id bigserial primary key, tx bigint not null, tbl text not null, op text not null, old jsonb, new jsonb,
  at timestamptz not null default now()
);
create table if not exists ops.offline_groups (tx bigint primary key, id uuid not null default gen_random_uuid());
create table if not exists ops.offline_state (key text primary key, value jsonb not null);
create table if not exists ops.offline_failed (
  id uuid primary key, what text not null, reason text not null, changes jsonb not null, at timestamptz not null default now()
);
create table if not exists ops.offline_hints (statement_id uuid primary key, account text not null);
create or replace function ops.note_change() returns trigger language plpgsql as $$
begin
  if tg_table_name = 'security_log' and to_jsonb(new)->>'kind' <> 'change' then return null; end if;
  insert into ops.offline_changes (tx, tbl, op, old, new) values (txid_current(), tg_table_name, tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  insert into ops.offline_groups (tx) values (txid_current()) on conflict do nothing;
  return null;
end $$;
${WATCHED.map((t) => `create or replace trigger zz_note after insert or update or delete on ops.${t} for each row execute function ops.note_change();`).join("\n")}
`;

export async function prepareOffline(database: Database) {
  await database.exec("set timezone = 'UTC'");
  await database.exec(TABLES);
}

export async function state<T>(q: Query, key: string): Promise<T | undefined> {
  return (await q("select value from ops.offline_state where key = $1", [key]))[0]?.value;
}
export const keep = (q: Query, key: string, value: unknown) =>
  q("insert into ops.offline_state values ($1,$2::jsonb) on conflict (key) do update set value = excluded.value", [
    key, JSON.stringify(value),
  ]);

/** What the top of every offline page says. */
export async function offlineStatus(q: Query) {
  const [{ n }] = await q("select count(*)::int as n from ops.offline_groups");
  const failed = await q("select id, what, reason, at from ops.offline_failed order by at");
  return { waiting: n as number, failed, copied: await state<string>(q, "copied_at") };
}
