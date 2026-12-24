import type { Query, Row } from "./db.ts";
import { date, refuse, text, type Input } from "./input.ts";
import { bankAccount, entryDate, nextNumber, paidBy, post, reverse } from "./ledger.ts";
import { notify } from "./notify.ts";
import { SELLERS, naira, parseNaira, rolesOf, today, type Role, type User } from "./rules.ts";

/** Who earns what. Anyone who is not a marketer, sales rep, marketing manager or director earns the "other" rate. */
export const RATE_KEYS = [
  ["field_marketer", "Marketers (authorised resellers)"],
  ["marketing_officer", "Sales reps"],
  ["marketing_manager", "Marketing manager"],
  ["director", "Each director"],
  ["other", "Other staff and people outside the company"],
] as const;
export type RateKey = (typeof RATE_KEYS)[number][0];
export const DEFAULT_RATES: Record<RateKey, number> = { field_marketer: 1, marketing_officer: 0.5, marketing_manager: 1, director: 5, other: 0.5 };

export type CommissionSettings = { rates: Record<RateKey, number>; base: "invoice_total" | "net_of_tax"; withholding: number };
/** Rates are in percent. Each sale keeps the rate it was made at. */
export async function commissionSettings(q: Query): Promise<CommissionSettings> {
  const [row] = await q("select value from ops.settings where key = 'commission'");
  const saved = (row?.value ?? {}) as Partial<CommissionSettings>;
  return { base: saved.base ?? "invoice_total", withholding: saved.withholding ?? 0, rates: { ...DEFAULT_RATES, ...saved.rates } };
}

/** Which rate a person earns: their best-paid selling role, or "other" for everyone else and for outside people. */
export function rateKey(s: CommissionSettings, person: User & { referrer?: boolean }): RateKey {
  if (person.referrer) return "other";
  const held = rolesOf(person).filter((r): r is Exclude<RateKey, "other"> => (SELLERS as Role[]).includes(r));
  return held.length ? held.reduce((best, r) => (s.rates[r] > s.rates[best] ? r : best)) : "other";
}
/** The day of the year, month and day, from which a year's commission can be paid out in cash. */
export const PAYOUT_FROM = "12-23";
/** "Other" commission is not kept for the year end: it is paid as soon as the sale is in the books. */
export const paidAtOnce = (key: RateKey) => key === "other";

/** What one sale earns, to the nearest whole naira, or null when this person's rate is nothing. */
export function commissionOn(s: CommissionSettings, invoice: { total: number; tax?: number; delivery?: { amount: number } }, person: User & { referrer?: boolean }) {
  const key = rateKey(s, person);
  const rate = s.rates[key];
  if (!rate) return null;
  // Commission is on the goods sold: the delivery fee is not part of the sale.
  const base = invoice.total - (invoice.delivery?.amount ?? 0) - (s.base === "net_of_tax" ? (invoice.tax ?? 0) : 0);
  return { key, base, rate: rate / 100, amount: Math.round((base * rate) / 10_000) * 100 };
}

/** Called in the same transaction that puts the invoice in the books, so one never happens without the other. */
export async function accrue(q: Query, user: User, sale: { order: Row; invoice: Row; soldOn: string }) {
  const [person] = await q("select * from ops.users where id = $1", [sale.order.attributed_to]);
  if (!person) return refuse("This order has nobody attached to it. The director has to choose who brought the sale.");
  const settings = await commissionSettings(q);
  const earned = commissionOn(settings, JSON.parse(sale.invoice.content), person as User);
  if (!earned) return;
  await q(
    `insert into ops.commission_entries (order_id, invoice_id, user_id, sold_on, year, base_kobo, rate, amount_kobo)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [sale.order.id, sale.invoice.id, person.id, sale.soldOn, Number(sale.soldOn.slice(0, 4)), earned.base, earned.rate, earned.amount],
  );
  await post(q, user, {
    date: await entryDate(q, sale.soldOn),
    memo: `Commission on ${sale.invoice.number}, ${person.name}`,
    source_type: "commission",
    source_id: sale.order.id,
    lines: [{ account: "6060", debit: earned.amount }, { account: "2300", credit: earned.amount }],
  });
  // Other staff and outside people are paid now, by transfer, cash or cheque: it goes straight to the accountant to pay.
  if (paidAtOnce(earned.key) && earned.amount > 0) {
    const number = await nextNumber(q, "COM");
    await q(
      `insert into ops.commission_payouts (number, year, user_id, amount_kobo, withheld_kobo, approved_by, order_id)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [number, Number(sale.soldOn.slice(0, 4)), person.id, earned.amount, Math.round((earned.amount * settings.withholding) / 10_000) * 100, user.id, sale.order.id],
    );
    await notify(q, { roles: ["accountant", "director"] }, "money",
      `Pay ${person.name} ${naira(earned.amount)} commission now for ${sale.invoice.number} (${number})`, "/staff/commission");
  }
}

/** Takes back the commission on a sale that is undone. If it was already paid, it comes off the next payout. */
export async function takeBack(q: Query, user: User, order: Row, reason: string) {
  // Commission waiting to be paid at once for this sale is simply not paid.
  await q("update ops.commission_payouts set status = 'cancelled' where order_id = $1 and status = 'approved' and payment_id is null", [order.id]);
  const open = await q(
    `select c.*, coalesce((select sum(p.amount_kobo) from ops.commission_entries p where p.partial_of = c.id), 0) as taken,
            coalesce((select sum(p.base_kobo) from ops.commission_entries p where p.partial_of = c.id), 0) as taken_base
     from ops.commission_entries c where order_id = $1 and reversal_of is null and partial_of is null
       and not exists (select 1 from ops.commission_entries r where r.reversal_of = c.id)`,
    [order.id],
  );
  const on = await entryDate(q);
  // Whatever was already taken back for returned goods is not taken back twice.
  for (const c of open) {
    await q(
      `insert into ops.commission_entries (order_id, invoice_id, user_id, sold_on, year, base_kobo, rate, amount_kobo, reversal_of, reason)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [c.order_id, c.invoice_id, c.user_id, on, Number(on.slice(0, 4)), -(Number(c.base_kobo) + Number(c.taken_base)), c.rate,
        -(Number(c.amount_kobo) + Number(c.taken)), c.id, reason.slice(0, 2000)],
    );
  }
  const entries = await q(
    `select id from ops.journal_entries e where source_id = $1 and source_type = 'commission' and reverses is null
       and not exists (select 1 from ops.journal_entries r where r.reverses = e.id)`,
    [order.id],
  );
  if (open.length) await reverse(q, user, entries.map((e) => e.id), reason.slice(0, 300));
}

// ---------- what is owed ----------

export type Owed = {
  id: string; name: string; role: Role; historical: boolean;
  sales: number; base: number; accrued: number; reversed: number; before: number; waiting: number; paid: number; owed: number;
};
/**
 * One row per person for a year. What an earlier year left unpaid is brought forward, so a part payment or
 * a sale taken back after it was paid simply changes the next year's balance.
 */
export async function commissionOwed(q: Query, year = Number(today().slice(0, 4)), person?: string): Promise<Owed[]> {
  const rows = await q(
    `select u.id, u.name, u.role, u.historical, e.*, p.* from ops.users u
     left join lateral (select
       count(*) filter (where year = $1 and reversal_of is null and partial_of is null) as sales,
       coalesce(sum(base_kobo) filter (where year = $1), 0) as base,
       coalesce(sum(amount_kobo) filter (where year = $1 and reversal_of is null and partial_of is null), 0) as accrued,
       coalesce(sum(amount_kobo) filter (where year = $1 and (reversal_of is not null or partial_of is not null)), 0) as reversed,
       coalesce(sum(amount_kobo) filter (where year < $1), 0) as earlier, coalesce(sum(amount_kobo), 0) as everything
       from ops.commission_entries c where c.user_id = u.id) e on true
     left join lateral (select
       coalesce(sum(amount_kobo) filter (where year = $1 and status = 'paid'), 0) as paid,
       coalesce(sum(amount_kobo) filter (where year = $1 and status = 'approved'), 0) as waiting,
       coalesce(sum(amount_kobo) filter (where year < $1), 0) as paid_earlier, coalesce(sum(amount_kobo), 0) as paid_ever
       from ops.commission_payouts x where x.user_id = u.id and status <> 'cancelled') p on true
     where ($2::text is null or u.id::text = $2) and (e.everything <> 0 or e.sales > 0 or p.paid_ever > 0)
     order by u.name`,
    [year, person ?? null],
  );
  return rows.map((r) => {
    const n = (key: string) => Number(r[key]);
    const before = n("earlier") - n("paid_earlier");
    const here = before + n("accrued") + n("reversed") - n("paid") - n("waiting");
    // Never more than is owed altogether, whichever year it is looked at from.
    const owed = Math.min(here, n("everything") - n("paid_ever"));
    return {
      id: r.id, name: r.name, role: r.role, historical: r.historical, sales: n("sales"), base: n("base"), accrued: n("accrued"),
      reversed: n("reversed"), before, waiting: n("waiting"), paid: n("paid"), owed,
    };
  });
}

/** Every entry of one person, oldest first. Payouts settle the oldest sales first. */
export async function commissionEntries(q: Query, person: string | null, year?: number): Promise<Row[]> {
  const rows = await q(
    `select c.*, c.sold_on::text as day, o.number as order_number, o.customer_name, d.number as invoice, u.name as seller,
            exists (select 1 from ops.commission_entries r where r.reversal_of = c.id) as undone
     from ops.commission_entries c join ops.orders o on o.id = c.order_id join ops.documents d on d.id = c.invoice_id
     join ops.users u on u.id = c.user_id
     where ($1::text is null or c.user_id::text = $1) order by c.sold_on, c.created_at, c.id`,
    [person],
  );
  const payouts = await q(
    `select user_id, number, paid_on::text as paid_on, amount_kobo from ops.commission_payouts where status = 'paid' order by paid_on, approved_at, number`,
  );
  const running = new Map<string, number>();
  for (const r of rows) {
    r.amount = Number(r.amount_kobo);
    r.base = Number(r.base_kobo);
    r.state = r.reversal_of || r.partial_of ? "Taken back" : r.undone ? "Sale undone" : "Owed";
    if (r.partial_of) running.set(r.user_id, (running.get(r.user_id) ?? 0) + r.amount);
    if (r.reversal_of || r.partial_of || r.undone) continue;
    const total = (running.get(r.user_id) ?? 0) + r.amount;
    running.set(r.user_id, total);
    let sum = 0;
    const by = payouts.filter((p) => p.user_id === r.user_id).find((p) => (sum += Number(p.amount_kobo)) >= total);
    if (by) Object.assign(r, { state: "Paid", payout: by.number, paid_on: by.paid_on });
  }
  return year ? rows.filter((r) => r.year === year) : rows;
}

export const payoutList = (q: Query, person: string | null = null) =>
  q(
    `select p.*, p.paid_on::text as paid, u.name as person, a.name as approver, e.method, e.reference, e.number as entry
     from ops.commission_payouts p join ops.users u on u.id = p.user_id join ops.users a on a.id = p.approved_by
     left join ops.journal_entries e on e.id = p.entry_id
     where ($1::text is null or p.user_id::text = $1) order by p.status <> 'approved', p.approved_at desc, p.number desc`,
    [person],
  );

// ---------- what can be done ----------

type Context = { q: Query; user: User; input: Input };
type Action = { role: "accountant" | "director"; run: (c: Context) => Promise<string> };

async function waitingPayout(q: Query, id = "") {
  const [row] = await q(
    "select p.*, u.name from ops.commission_payouts p join ops.users u on u.id = p.user_id where p.id::text = $1 for update of p", [id],
  );
  if (!row) refuse("That payout was not found.");
  if (row.status !== "approved") refuse("That payout has already been paid or cancelled.");
  if (row.payment_id) refuse("This commission is paying for an order. Void that payment instead.");
  return row;
}

export const COMMISSION_ACTIONS: Record<string, Action> = {
  commission_settings: {
    role: "director",
    run: async ({ q, input }) => {
      const percent = (key: string, label: string, max: number) => {
        const n = Number(input[key]);
        return input[key]?.trim() && n >= 0 && n <= max ? n : refuse(`Enter ${label} between 0 and ${max}.`);
      };
      const value: CommissionSettings = {
        rates: Object.fromEntries(RATE_KEYS.map(([key, label]) => [key, percent(`rate_${key}`, `a rate for ${label.toLowerCase()}`, 50)])) as Record<RateKey, number>,
        base: input.base === "net_of_tax" ? "net_of_tax" : "invoice_total",
        withholding: percent("withholding", "a tax rate", 50),
      };
      await q(
        "insert into ops.settings (key, value) values ('commission', $1::jsonb) on conflict (key) do update set value = excluded.value",
        [JSON.stringify(value)],
      );
      return `Changed commission on the ${value.base === "net_of_tax" ? "invoice before VAT" : "invoice total"} to ${
        RATE_KEYS.map(([key, label]) => `${label.toLowerCase()} ${value.rates[key]}%`).join(", ")}, tax withheld ${value.withholding}%. Earlier sales keep their rate`;
    },
  },
  approve_payouts: {
    role: "director",
    run: async ({ q, user, input }) => {
      const year = Number(input.year);
      if (!Number.isInteger(year) || year < 2000 || year > Number(today().slice(0, 4))) refuse("Choose a year.");
      // During the year commission buys goods; it is paid out in cash from 23 December.
      if (today() < `${year}-${PAYOUT_FROM}`) refuse(`Commission for ${year} is paid out from 23 December ${year}. Until then it can be used to pay for orders.`);
      // Two approvals at the same moment must not both see the same balance.
      await q("lock table ops.commission_payouts in exclusive mode");
      const { withholding } = await commissionSettings(q);
      const done: string[] = [];
      for (const p of await commissionOwed(q, year)) {
        if (input[`pay_${p.id}`] !== "on") continue;
        const amount = parseNaira(input[`amount_${p.id}`] ?? "") || refuse(`Enter a valid amount for ${p.name}.`);
        if (amount > p.owed) refuse(`${p.name} is owed ${naira(Math.max(p.owed, 0))}, so no more than that can be paid.`);
        await q(
          "insert into ops.commission_payouts (number, year, user_id, amount_kobo, withheld_kobo, approved_by) values ($1,$2,$3,$4,$5,$6)",
          [await nextNumber(q, "COM"), year, p.id, amount, Math.round((amount * withholding) / 10_000) * 100, user.id],
        );
        done.push(`${p.name} ${naira(amount)}`);
      }
      if (!done.length) refuse("Tick at least one person.");
      return `Approved commission for ${year}: ${done.join(", ")}`;
    },
  },
  cancel_payout: {
    role: "director",
    run: async ({ q, input }) => {
      const row = await waitingPayout(q, input.payout_id);
      const reason = text(input, "note", "A reason");
      await q("update ops.commission_payouts set status = 'cancelled' where id = $1", [row.id]);
      return `Cancelled ${row.number} for ${row.name}: ${reason}`;
    },
  },
  pay_payout: {
    role: "accountant",
    run: async ({ q, user, input }) => {
      const row = await waitingPayout(q, input.payout_id);
      const account = await bankAccount(q, input.account ?? "");
      const how = paidBy(input);
      const on = date(input, "paid_on", "payment date");
      if (on > today()) refuse("The payment date cannot be in the future.");
      const [gross, tax] = [Number(row.amount_kobo), Number(row.withheld_kobo)];
      const entry = await post(q, user, {
        date: on,
        memo: `Commission for ${row.year} paid to ${row.name}, ${row.number}${tax ? `, after ${naira(tax)} tax` : ""}`,
        source_type: "commission_payment",
        source_id: row.id,
        payee: row.name,
        ...how,
        lines: [{ account: "2300", debit: gross }, { account, credit: gross - tax }, { account: "2310", credit: tax }],
      });
      await q("update ops.commission_payouts set status = 'paid', paid_on = $2, paid_by = $3, entry_id = $4 where id = $1", [row.id, on, user.id, entry]);
      return `Paid ${row.number} to ${row.name}, ${naira(gross - tax)}`;
    },
  },
};
