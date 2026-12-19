import { loadCopy, takeCopy, type Copy } from "./copy.ts";
import type { Database, Query, Row } from "./db.ts";
import { Refused, refuse } from "./input.ts";
import { OFFLINE_IDS, WATCHED, keep, state } from "./offline.ts";

export type Change = { tbl: string; op: "INSERT" | "UPDATE" | "DELETE"; old: string | null; new: string | null };
export type Group = { id: string; changes: Change[] };
/** What goes to the live books: the changes, and what the offline copy knew when it was made. */
export type Parcel = { groups: Group[]; copied_at: string | null; events: Record<string, number> };
export type Outcome = { id: string; error?: string };

const KEYS: Record<string, string> = { accounts: "code", closed_periods: "period", counters: "name", settings: "key" };
const keyOf = (table: string) => KEYS[table] ?? "id";
// These ids only give the order, so the live database hands out its own.
const OWN_IDS = ["events", "security_log"];
const TABLES = new Set(WATCHED);

export async function parcel(q: Query): Promise<Parcel> {
  const rows = await q(
    `select g.id as group_id, c.tbl, c.op, c.old::text as old, c.new::text as new
     from ops.offline_changes c join ops.offline_groups g on g.tx = c.tx order by c.id`,
  );
  const groups = new Map<string, Group>();
  for (const { group_id, ...change } of rows) {
    if (!groups.has(group_id)) groups.set(group_id, { id: group_id, changes: [] });
    groups.get(group_id)!.changes.push(change as Change);
  }
  return {
    groups: [...groups.values()],
    copied_at: (await state<string>(q, "copied_at")) ?? null,
    events: (await state<Record<string, number>>(q, "events")) ?? {},
  };
}

async function apply(q: Query, { tbl, op, old, new: next }: Change, copiedAt: string | null, added: string[]) {
  if (!TABLES.has(tbl)) refuse("This kind of change cannot be sent.");
  const [table, key] = [`ops.${tbl}`, keyOf(tbl)];
  if (tbl === "counters" && next) {
    await q(
      `insert into ops.counters as c select * from jsonb_populate_record(null::ops.counters, $1::jsonb)
       on conflict (name) do update set value = greatest(c.value, excluded.value)`,
      [next],
    );
    return;
  }
  if (op === "INSERT") {
    const row = JSON.parse(next!) as Row;
    if (tbl === "statement_lines") {
      const same = await q(
        `select 1 from ops.statement_lines where account = $1 and date = $2::date and description = $3
           and amount_kobo = $4 and created_at > $5::timestamptz and not (id::text = any($6))`,
        [row.account, row.date, row.description, row.amount_kobo, copiedAt ?? "-infinity", added],
      );
      if (same.length) refuse("The same bank line was also added online.");
    }
    const columns = Object.keys(row).filter((c) => !(c === "id" && OWN_IDS.includes(tbl))).map((c) => `"${c}"`).join(", ");
    await q(`insert into ${table} (${columns}) select ${columns} from jsonb_populate_record(null::${table}, $1::jsonb)`, [next]);
    return;
  }
  const [live] = await q(
    `select to_jsonb(t) = $1::jsonb as same from ${table} t
     where t."${key}" = (jsonb_populate_record(null::${table}, $1::jsonb))."${key}" for update`,
    [old],
  );
  if (!live?.same) refuse("Somebody changed the same record online.");
  if (op === "DELETE") {
    await q(`delete from ${table} where "${key}" = (jsonb_populate_record(null::${table}, $1::jsonb))."${key}"`, [old]);
    return;
  }
  const [before, after] = [JSON.parse(old!) as Row, JSON.parse(next!) as Row];
  const changed = Object.keys(after).filter((c) => JSON.stringify(after[c]) !== JSON.stringify(before[c]));
  if (!changed.length) return;
  await q(
    `update ${table} t set ${changed.map((c) => `"${c}" = n."${c}"`).join(", ")}
     from jsonb_populate_record(null::${table}, $1::jsonb) n where t."${key}" = n."${key}"`,
    [next],
  );
}

/** A refusal by the rules, rather than a connection that dropped. */
const isRule = (error: unknown) => /^(22|23|P0|42|21)/.test((error as { code?: string }).code ?? "");

/** Puts each group into the live books whole or not at all. Sending the same parcel twice changes nothing. */
export async function deliver(live: Database, { groups, copied_at, events }: Parcel): Promise<Outcome[]> {
  // Anything that happened to an order online since the copy was made.
  const ours = new Set(
    groups.flatMap((g) => g.changes).filter((c) => c.tbl === "events" && c.new).map((c) => {
      const e = JSON.parse(c.new!) as Row;
      return `${e.order_id} ${Date.parse(e.created_at)}`;
    }),
  );
  // Two lines that are alike on one statement are both real.
  const added = groups.flatMap((g) => g.changes).filter((c) => c.tbl === "statement_lines" && c.op === "INSERT").map((c) => JSON.parse(c.new!).id as string);
  const outcomes: Outcome[] = [];
  for (const group of groups) {
    try {
      await live.tx(async (q) => {
        await q("set local timezone = 'UTC'");
        const fresh = await q("insert into ops.offline_batches (id) values ($1) on conflict do nothing returning id", [group.id]);
        if (!fresh.length) return;
        const orders = new Set(
          group.changes.flatMap((c) => {
            const row = JSON.parse(c.new ?? c.old!) as Row;
            return c.tbl === "orders" ? (c.op === "INSERT" ? [] : [row.id as string]) : row.order_id ? [row.order_id as string] : [];
          }),
        );
        for (const id of orders) {
          await q("select 1 from ops.orders where id = $1 for update", [id]);
          const later = await q("select created_at from ops.events where order_id = $1 and id > $2", [id, events[id] ?? 0]);
          if (later.some((e) => !ours.has(`${id} ${new Date(e.created_at).getTime()}`))) {
            refuse("Somebody worked on this order online.");
          }
        }
        for (const change of group.changes) await apply(q, change, copied_at, added);
      });
      outcomes.push({ id: group.id });
    } catch (error) {
      if (error instanceof Refused) outcomes.push({ id: group.id, error: error.message });
      else if (isRule(error)) outcomes.push({ id: group.id, error: plain(error as Error) });
      else throw error;
    }
  }
  return outcomes;
}

const plain = ({ message }: Error) =>
  /are closed/.test(message) ? `${message[0].toUpperCase()}${message.slice(1)}.`
  : /duplicate key/.test(message) ? "It was already recorded online."
  : /foreign key/.test(message) ? "It depends on another change that could not be sent."
  : `The live books refused it: ${message}`;

export const copyLive = (live: Database) =>
  live.tx(async (q) => {
    await q("set transaction isolation level repeatable read, read only");
    await q("set local timezone = 'UTC'");
    return takeCopy(q);
  });

/** One line for each group, for the list of what could not be sent. */
const describe = ({ changes }: Group) =>
  changes.flatMap((c) => {
    const row = JSON.parse(c.new ?? c.old!) as Row;
    return c.tbl === "security_log" ? [row.event as string]
      : c.tbl === "events" ? [`${(row.action as string).replaceAll("_", " ")} on an order`]
      : c.tbl === "journal_entries" ? [`${row.number}, ${row.memo}`] : [];
  }).join("; ").slice(0, 500) || "A change";

/** Replaces the offline copy, after everything in `sent` has been dealt with. */
export async function settle(local: Database, copy: Copy, sent: Group[], outcomes: Outcome[]) {
  await local.tx(async (q) => {
    const waiting = await q("select id from ops.offline_groups");
    const known = new Set(outcomes.map((o) => o.id));
    if (waiting.some((g) => !known.has(g.id))) refuse("Something was recorded while this was running. Please press it again.");
    for (const { id, error } of outcomes) {
      if (!error) continue;
      const group = sent.find((g) => g.id === id)!;
      await q("insert into ops.offline_failed (id, what, reason, changes) values ($1,$2,$3,$4::jsonb) on conflict do nothing", [
        id, describe(group), error, JSON.stringify(group.changes),
      ]);
    }
    const tables = Object.fromEntries(Object.entries(copy.tables).filter(([name]) => name !== "offline_batches"));
    await loadCopy(q, { ...copy, tables });
    await q("delete from ops.offline_changes");
    await q("delete from ops.offline_groups");
    await q("delete from ops.offline_hints h where not exists (select 1 from ops.statement_lines s where s.id = h.statement_id)");
    await q(
      `select setval(pg_get_serial_sequence('ops.journal_lines', 'id'),
         greatest(${OFFLINE_IDS}, coalesce((select max(id) from ops.journal_lines), 0)) + 1, false)`,
    );
    const last = await q("select order_id, max(id)::text as id from ops.events group by 1");
    await keep(q, "events", Object.fromEntries(last.map((e) => [e.order_id, Number(e.id)])));
    await keep(q, "copied_at", copy.saved_at);
  });
}
