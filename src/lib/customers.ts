import type { Query, Row } from "./db.ts";
import { optional, refuse, text, type Input } from "./input.ts";
import { has, today, type User } from "./rules.ts";

/** Who can open the customer list. Money on it is for those who see prices. */
export const seesCustomers = (user: User) => has(user, "marketing_manager", "accountant", "director") || !!user.signs;
export const editsCustomers = (user: User) => has(user, "marketing_manager", "accountant", "director");

/** The total on each order's latest signed invoice, paid so far and refunded, per order. */
const SALES = `
  select o.id, o.customer_id, o.number, o.sold_on, o.created_at, o.status,
    coalesce((select (d.content::jsonb->>'total')::bigint from ops.documents d
      where d.order_id = o.id and d.kind = 'invoice' and d.status = 'signed' order by d.version desc limit 1), 0) as invoiced,
    coalesce((select sum(p.amount_kobo) from ops.payments p where p.order_id = o.id and p.voided_at is null), 0) as paid,
    coalesce((select sum(r.amount_kobo) from ops.refunds r where r.order_id = o.id), 0)
      - coalesce((select sum(x.credit_kobo) from ops.returns x where x.order_id = o.id), 0) as refunded
  from ops.orders o where o.status <> 'cancelled'`;

export async function listCustomers(q: Query, search = "", { bin = false } = {}): Promise<Row[]> {
  const like = `%${search.trim().toLowerCase()}%`;
  return q(
    `with s as (${SALES})
     select c.id, c.name, c.phone, c.terms_days, c.notes, c.deleted_at, c.anonymized_at,
       count(s.id)::int as orders, coalesce(sum(s.invoiced), 0)::bigint as spend,
       coalesce(sum(greatest(s.invoiced - s.paid + s.refunded, 0)) filter (where s.invoiced > 0), 0)::bigint as balance,
       coalesce(sum(greatest(s.invoiced - s.paid + s.refunded, 0)) filter (where s.invoiced > 0
         and s.sold_on + c.terms_days < $3::date), 0)::bigint as overdue,
       max(s.created_at) as last_order
     from ops.customers c left join s on s.customer_id = c.id
     where (c.deleted_at is not null) = $2 and ($1 = '%%' or lower(c.name) like $1 or c.phone like $1)
     group by c.id order by max(s.created_at) desc nulls last, c.name limit 500`,
    [like, bin, today()],
  );
}

export async function getCustomer(q: Query, id: string) {
  const [customer] = await q("select * from ops.customers where id::text = $1", [id]);
  if (!customer) return null;
  const orders = await q(`with s as (${SALES}) select * from s where customer_id = $1 order by created_at desc`, [customer.id]);
  const balance = orders.reduce((t, o) => t + (Number(o.invoiced) > 0 ? Math.max(Number(o.invoiced) - Number(o.paid) + Number(o.refunded), 0) : 0), 0);
  const templates = await q("select * from ops.order_templates where customer_id = $1 and active order by name", [customer.id]);
  return { customer, orders, balance, templates };
}

/** Customers an order could belong to: the same phone, or a name that looks the same. */
export async function lookAlikes(q: Query, phone: string, name: string): Promise<Row[]> {
  const words = name.toLowerCase().split(/\s+/).filter((w) => w.length > 2).slice(0, 3);
  return q(
    `select id, name, phone, notes, ops.phone_key($1) = phone as same_phone from ops.customers
     where deleted_at is null and anonymized_at is null
       and (phone = ops.phone_key($1) or ($2::text[] <> '{}' and (select bool_and(lower(name) like '%' || w || '%') from unnest($2::text[]) w)))
     order by ops.phone_key($1) = phone desc, name limit 5`,
    [phone, words],
  );
}

/** Every sale and payment for one customer up to a date, with the running balance. */
export async function statementOf(q: Query, id: string, to = today()) {
  const found = await getCustomer(q, id);
  if (!found) return null;
  const lines = await q(
    `select * from (
       select o.sold_on as date, o.number as ref, 'Invoice ' || d.number as what, (d.content::jsonb->>'total')::bigint as charged, 0::bigint as paid
       from ops.orders o join lateral (select number, content from ops.documents d where d.order_id = o.id and d.kind = 'invoice'
         and d.status = 'signed' order by version desc limit 1) d on true
       where o.customer_id = $1 and o.status <> 'cancelled' and o.sold_on <= $2::date
       union all
       select p.paid_on, o.number, 'Payment, ' || p.method || coalesce(' ' || nullif(p.reference, ''), ''), 0, p.amount_kobo
       from ops.payments p join ops.orders o on o.id = p.order_id
       where o.customer_id = $1 and p.voided_at is null and p.paid_on <= $2::date
       union all
       select r.paid_on, o.number, 'Refund', r.amount_kobo, 0
       from ops.refunds r join ops.orders o on o.id = r.order_id where o.customer_id = $1 and r.paid_on <= $2::date
       union all
       select x.created_at::date, o.number, 'Credit note ' || x.number || ', goods returned', 0, x.credit_kobo
       from ops.returns x join ops.orders o on o.id = x.order_id where o.customer_id = $1 and x.credit_kobo > 0 and x.created_at::date <= $2::date
     ) x order by date, ref`,
    [found.customer.id, to],
  );
  let running = 0;
  const rows = lines.map((l) => {
    running += Number(l.charged) - Number(l.paid);
    return { ref: String(l.ref), what: String(l.what), date: String(l.date instanceof Date ? l.date.toISOString().slice(0, 10) : l.date).slice(0, 10), charged: Number(l.charged), paid: Number(l.paid), balance: running };
  });
  return { customer: found.customer, rows, balance: running, to };
}

export async function saveCustomer(q: Query, input: Input) {
  const terms = Number(input.terms_days ?? 15);
  if (!Number.isInteger(terms) || terms < 0 || terms > 365) refuse("Payment terms are a number of days, 0 to 365.");
  const [row] = await q(
    `update ops.customers set name = $2, email = $3, address = $4, notes = $5, terms_days = $6, notify = $7
     where id::text = $1 and anonymized_at is null returning name`,
    [input.customer_id ?? "", text(input, "name", "Name", 200), optional(input, "email", 200), optional(input, "address", 500),
      optional(input, "notes", 1000), terms, input.notify === "on"],
  );
  return row ?? refuse("That customer was not found.");
}

/**
 * Removes a customer's name and phone everywhere they appear in orders. Signed invoices and the books
 * keep their figures, as the law requires, but no longer say who the customer was.
 */
export async function anonymize(q: Query, id: string) {
  const [c] = await q("select id, name from ops.customers where id::text = $1 and anonymized_at is null", [id]);
  if (!c) refuse("That customer was not found or has already been removed.");
  const tag = `removed-${String(c.id).slice(0, 8)}`;
  await q(
    "update ops.orders set customer_name = 'Removed customer', customer_phone = $2, address = '', notes = '' where customer_id = $1",
    [c.id, tag],
  );
  await q(
    "update ops.customers set name = 'Removed customer', phone = $2, email = '', address = '', notes = '', notify = false, anonymized_at = now() where id = $1",
    [c.id, tag],
  );
  return c.name as string;
}
