// What runs every morning at 7am Lagos time: monthly orders drafted, late orders and low stock flagged,
// passwords about to run out, the director's morning summary and, on Mondays, the weekly report.
import type { Database, Row } from "./db.ts";
import { overview } from "./finance.ts";
import { billsDue, byStage, lateOrders, lowStock, targetProgress } from "./kpi.ts";
import { mailReady, sendMail } from "./mail.ts";
import { notify } from "./notify.ts";
import { ROLES, STATUSES, naira, today, type Role, type Status, type User } from "./rules.ts";
import { createOrder, nextFor } from "./workflow.ts";

export async function daily(database: Database, on = today()) {
  const q = database.query;
  const done: string[] = [];

  // Monthly orders: drafted for the marketing manager to review, never sent on by themselves.
  const day = Number(on.slice(8, 10));
  const due = await q(
    `select t.*, c.name as customer, c.phone from ops.order_templates t join ops.customers c on c.id = t.customer_id
     where t.active and t.day_of_month = $1 and (t.last_run is null or date_trunc('month', t.last_run) < date_trunc('month', $2::date))
       and c.deleted_at is null and c.anonymized_at is null`,
    [day, on],
  );
  for (const t of due) {
    const [creator] = await q("select id, name, email, role, extra_roles from ops.users where id = $1 and active", [t.created_by]);
    if (!creator) continue;
    try {
      const id = await createOrder(database, creator as User, {
        customer_name: t.customer, customer_phone: t.phone, fulfilment: t.fulfilment, address: t.address,
        notes: `Monthly order "${t.name}", drafted automatically. Call the customer to confirm before accepting.`, items: JSON.stringify(t.items),
      });
      await q("update ops.order_templates set last_run = $2 where id = $1", [t.id, on]);
      await notify(q, { roles: ["marketing_manager"], users: [creator.id] }, "recurring", `The monthly order "${t.name}" for ${t.customer} was drafted. Confirm it with the customer.`, `/staff/orders/${id}`);
      done.push(`drafted ${t.name}`);
    } catch (error) {
      console.error("Monthly order not drafted", t.id, (error as Error).message);
    }
  }

  // Late orders: whoever the order waits on, and the director, once per order and step.
  const late = await lateOrders(q);
  for (const o of late) {
    const [full] = await q("select * from ops.orders where id = $1", [o.id]);
    const waiting = full && nextFor(full);
    const roles: Role[] = ["director", ...(waiting ? [waiting.role as Role] : [])];
    await notify(q, { roles }, "late", `${o.number} ${o.customer_name} has waited ${o.hours} hours at "${STATUSES[o.status as Status]}" (limit ${o.limit}).`,
      `/staff/orders/${o.id}`, `late:${o.id}:${o.status}:${new Date(full.waiting_since).toISOString()}`);
  }
  done.push(`${late.length} late`);

  // Low stock, once a day.
  const low = await lowStock(q);
  for (const p of low) {
    await notify(q, { roles: ["warehouse", "director"] }, "stock", `Low stock: ${p.name}, ${Number(p.stock)} ${p.unit} left (alert line ${Number(p.low_at)}).`, "/staff/stock", `low:${p.id}:${on}`);
  }

  // Passwords that run out within ten days.
  const expiring = await q(
    `select id, name, 90 - extract(day from now() - password_changed_at)::int as days from ops.users
     where active and role in ('director','accountant') and password_changed_at < now() - interval '80 days'`,
  );
  for (const u of expiring) {
    await notify(q, { users: [u.id] }, "security", `Your password must be changed within ${Math.max(u.days, 0)} days. Change it from Your account.`, "/staff/account", `pw:${u.id}:${on.slice(0, 7)}:${Math.floor(u.days / 5)}`);
  }

  // The director's morning summary.
  const summary = await morningSummary(database);
  await notify(q, { roles: ["director"] }, "digest", summary.short, "/staff", `digest:${on}`);
  if (mailReady()) {
    const directors = await q("select email from ops.users where role = 'director' and active and not ('digest' = any(muted))");
    if (directors.length) await sendMail(directors.map((d) => d.email), `Morning summary, ${on}`, summary.full);
  }

  // Mondays: the weekly report on sales by person and cash.
  if (new Date(`${on}T12:00:00Z`).getUTCDay() === 1) {
    const report = await weeklyReport(database);
    await notify(q, { roles: ["director"] }, "digest", "The weekly report on sales by person and cash is ready.", "/staff/reports", `weekly:${on}`);
    if (mailReady()) {
      const directors = await q("select email from ops.users where role = 'director' and active and not ('digest' = any(muted))");
      if (directors.length) await sendMail(directors.map((d) => d.email), `Weekly report, ${on}`, report);
    }
  }

  await q("delete from ops.sessions where expires_at < now() - interval '1 day'");
  await q("delete from ops.password_resets where expires_at < now() - interval '7 days'");
  return done;
}

async function morningSummary(database: Database) {
  const q = database.query;
  const [{ cards }, stages, late, due, low] = await Promise.all([overview(q), byStage(q), lateOrders(q), billsDue(q), lowStock(q)]);
  const card = (name: string) => {
    const found = cards.find(([label]) => label === name);
    return found ? (typeof found[1] === "number" ? naira(found[1]) : found[1]) : "";
  };
  const gates = stages.filter((s) => ["item_list_review", "invoice_review", "waybill_review"].includes(s.status));
  const waiting = gates.reduce((t, s) => t + s.n, 0);
  const lines = [
    `Waiting for your approval: ${waiting ? gates.map((g) => `${g.n} ${g.name.toLowerCase()}`).join(", ") : "nothing"}.`,
    `Cash and bank at the start of the day: ${card("Cash and bank")}.`,
    `Sales this month: ${card("Sales this month")}. Customers owe ${card("Customers owe")}.`,
    `Commission owed: ${card("Commission we owe")}.`,
    `Bills due this week: ${due.length ? `${due.length}, ${naira(due.reduce((t: number, b: Row) => t + Number(b.amount_kobo), 0))}` : "none"}.`,
    `Orders waiting too long: ${late.length}.`,
    ...(low.length ? [`Low stock: ${low.map((p) => p.name).join(", ")}.`] : []),
  ];
  return {
    short: `Good morning. ${waiting} waiting for your approval, ${late.length} late, cash ${card("Cash and bank")}.`,
    full: `Good morning,\n\n${lines.join("\n")}\n\nOpen the dashboard: ${process.env.SITE_URL ?? "https://rilstack.xyz"}/staff\n\nRick Investments Limited`,
  };
}

async function weeklyReport(database: Database) {
  const q = database.query;
  const [targets, { cards }] = await Promise.all([targetProgress(q), overview(q)]);
  const cash = cards.find(([label]) => label === "Cash and bank")?.[1];
  const rows = targets.map((t) => {
    const target = Number(t.month_target ?? 0);
    return `  ${t.name} (${ROLES[t.role as Role]}): ${naira(Number(t.month_kobo))}${target ? ` of ${naira(target)}, ${Math.round((Number(t.month_kobo) / target) * 100)}%` : ""}`;
  });
  return `Sales by person, this month:\n${rows.join("\n") || "  No sales yet."}\n\nCash and bank: ${typeof cash === "number" ? naira(cash) : cash}\n\nRick Investments Limited`;
}
