import type { Database, Query } from "./db.ts";
import { isOffline } from "./offline.ts";
import type { Status } from "./rules.ts";

/** The director's settings for safety and timing. Kept in ops.settings under 'controls'. */
export type Controls = {
  /** The connections the director may log in from. Empty means anywhere. */
  director_ips: string[];
  /** Hours an order may wait at a step before it is flagged as late. */
  sla_hours: Partial<Record<Status, number>>;
  /** Years orders and money records are kept. The audit log is kept for ever. */
  retention_years: number;
  /** Bills at or above this need the director's approval before they are paid (kobo, 0 = never). */
  director_above: number;
  /** Bills at or above this need both the accountant and the director (kobo, 0 = never). */
  both_above: number;
  /** Who holds the petty cash, and the float it is topped back up to (kobo). */
  petty_custodian: string;
  petty_float: number;
};

export const DEFAULT_SLA: Partial<Record<Status, number>> = {
  submitted: 4,
  accepted: 8,
  item_list_review: 24,
  items_approved: 48,
  payment_confirmed: 8,
  invoice_review: 24,
  invoice_signed: 8,
  invoice_recorded: 24,
  goods_loaded: 8,
  waybill_review: 24,
  waybill_signed: 24,
  dispatched: 48,
};

export const DEFAULT_CONTROLS: Controls = {
  director_ips: [],
  sla_hours: DEFAULT_SLA,
  retention_years: 7,
  director_above: 50_000_000, // ₦500,000
  both_above: 200_000_000, // ₦2,000,000
  petty_custodian: "",
  petty_float: 5_000_000, // ₦50,000
};

export async function controls(q: Query): Promise<Controls> {
  const [row] = await q("select value from ops.settings where key = 'controls'");
  const saved = (row?.value ?? {}) as Partial<Controls>;
  return { ...DEFAULT_CONTROLS, ...saved, sla_hours: { ...DEFAULT_SLA, ...saved.sla_hours } };
}

export async function saveControls(q: Query, change: Partial<Controls>) {
  const value = { ...(await controls(q)), ...change };
  await q(
    "insert into ops.settings (key, value) values ('controls', $1::jsonb) on conflict (key) do update set value = excluded.value",
    [JSON.stringify(value)],
  );
  return value;
}

/** Why a director may not log in from here, or "" when they may. */
export async function outsideAllowedPlaces(database: Database, userId: string, ip: string) {
  if (isOffline()) return "";
  const [user] = await database.query("select role from ops.users where id = $1", [userId]);
  if (user?.role !== "director") return "";
  const { director_ips } = await controls(database.query);
  if (!director_ips.length || director_ips.includes(ip)) return "";
  return "The director's account can only log in from the connections set in Settings.";
}
