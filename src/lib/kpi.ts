import { controls } from "./controls.ts";
import type { Query, Row } from "./db.ts";
import { STATUSES, today, type Status } from "./rules.ts";

const OPEN: Status[] = ["submitted", "returned", "accepted", "item_list_review", "items_approved", "payment_confirmed", "invoice_review",
  "invoice_signed", "invoice_recorded", "goods_loaded", "waybill_review", "waybill_signed", "dispatched", "picked_up"];

/** Open orders past the director's limit for their step, longest first. */
export async function lateOrders(q: Query): Promise<Row[]> {
  const { sla_hours } = await controls(q);
  const rows = await q(
    `select id, number, customer_name, status, waiting_since, extract(epoch from now() - waiting_since) / 3600 as hours
     from ops.orders where status = any($1::text[]) order by waiting_since`,
    [OPEN],
  );
  return rows.filter((r) => sla_hours[r.status as Status] && Number(r.hours) > sla_hours[r.status as Status]!)
    .map((r) => ({ ...r, hours: Math.floor(Number(r.hours)), limit: sla_hours[r.status as Status] }));
}

/** Counted products at or below their low-stock line. */
export const lowStock = (q: Query) =>
  q(`select id, name, unit, stock, low_at from ops.products p
     where active and deleted_at is null and low_at is not null and stock <= low_at
       and exists (select 1 from ops.stock_moves m where m.product_id = p.id and m.order_id is null)
     order by stock - low_at`);

/** Sales for each person against their target this month and quarter. */
export async function targetProgress(q: Query, on = today()) {
  const month = on.slice(0, 7);
  const quarter = `${on.slice(0, 4)}-Q${Math.ceil(Number(on.slice(5, 7)) / 3)}`;
  const qStart = `${on.slice(0, 4)}-${String((Math.ceil(Number(on.slice(5, 7)) / 3) - 1) * 3 + 1).padStart(2, "0")}-01`;
  return q(
    `with sales as (
       select o.attributed_to as user_id,
         sum(case when o.sold_on >= $3::date then t.total else 0 end) as month_kobo,
         sum(case when o.sold_on >= $4::date then t.total else 0 end) as quarter_kobo
       from ops.orders o
       join lateral (select (content::jsonb->>'total')::bigint as total from ops.documents d
         where d.order_id = o.id and d.kind = 'invoice' and d.status = 'signed' order by version desc limit 1) t on true
       where o.status <> 'cancelled' and o.sold_on >= $4::date group by 1)
     select u.id, u.name, u.role, coalesce(s.month_kobo, 0)::bigint as month_kobo, coalesce(s.quarter_kobo, 0)::bigint as quarter_kobo,
       (select amount_kobo from ops.targets where user_id = u.id and period = $1) as month_target,
       (select amount_kobo from ops.targets where user_id = u.id and period = $2) as quarter_target
     from ops.users u left join sales s on s.user_id = u.id
     where u.active and (s.user_id is not null or exists (select 1 from ops.targets t where t.user_id = u.id and t.period in ($1, $2)))
     order by coalesce(s.month_kobo, 0) desc`,
    [month, quarter, `${month}-01`, qStart],
  );
}

/** How many open orders sit at each step. */
export async function byStage(q: Query) {
  const rows = await q("select status, count(*)::int as n from ops.orders where status = any($1::text[]) group by status", [OPEN]);
  return OPEN.map((s) => ({ status: s, name: STATUSES[s], n: Number(rows.find((r) => r.status === s)?.n ?? 0) })).filter((s) => s.n);
}

/** Unpaid bills due within seven days, or already overdue. */
export const billsDue = (q: Query) =>
  q(`select id, number, supplier, amount_kobo, due_on::text as due_on from ops.bills
     where voided_at is null and paid_on is null and due_on is not null and due_on <= current_date + 7 order by due_on`);
