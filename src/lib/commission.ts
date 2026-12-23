import type { Query, Row } from "./db.ts";
import { date, refuse, text, type Input } from "./input.ts";
import { bankAccount, entryDate, nextNumber, paidBy, post, reverse } from "./ledger.ts";
import { SELLERS, naira, parseNaira, rolesOf, today, type Role, type User } from "./rules.ts";

export type CommissionSettings = { rate: number; base: "invoice_total" | "net_of_tax"; roles: Role[]; withholding: number };
/** Rates are in percent. Each sale keeps the rate it was made at. */
export async function commissionSettings(q: Query): Promise<CommissionSettings> {
  const [row] = await q("select value from ops.settings where key = 'commission'");
  return { rate: 2, base: "invoice_total", roles: SELLERS, withholding: 0, ...(row?.value as object) };
}

/** What one sale earns, to the nearest whole naira, or null when this person's role earns nothing. */
export function commissionOn(s: CommissionSettings, invoice: { total: number; tax?: number; delivery?: { amount: number } }, person: User) {
  if (!rolesOf(person).some((r) => s.roles.includes(r))) return null;
  // Commission is on the goods sold: the delivery fee is not part of the sale.
  const base = invoice.total - (invoice.delivery?.amount ?? 0) - (s.base === "net_of_tax" ? (invoice.tax ?? 0) : 0);
  return { base, rate: s.rate / 100, amount: Math.round((base * s.rate) / 10_000) * 100 };
}

/** Called in the same transaction that puts the invoice in the books, so one never happens without the other. */
export async function accrue(q: Query, user: User, sale: { order: Row; invoice: Row; soldOn: string }) {
  const [person] = await q("select * from ops.users where id = $1", [sale.order.attributed_to]);
  if (!person) return refuse("This order has nobody attached to it. The director has to choose who brought the sale.");
  const earned = commissionOn(await commissionSettings(q), JSON.parse(sale.invoice.content), person as User);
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
}

/** Takes back the commission on a sale that is undone. If it was already paid, it comes off the next payout. */
export async function takeBack(q: Query, user: User, order: Row, reason: string) {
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
        rate: percent("rate", "a rate", 50),
        base: input.base === "net_of_tax" ? "net_of_tax" : "invoice_total",
        roles: SELLERS.filter((r) => input[`role_${r}`] === "on"),
        withholding: percent("withholding", "a tax rate", 50),
      };
      await q(
        "insert into ops.settings (key, value) values ('commission', $1::jsonb) on conflict (key) do update set value = excluded.value",
        [JSON.stringify(value)],
      );
      return `Changed commission to ${value.rate}% of the ${value.base === "net_of_tax" ? "invoice before VAT" : "invoice total"}, for ${
        value.roles.map((r) => r.replaceAll("_", " ")).join(", ") || "nobody"}, tax withheld ${value.withholding}%. Earlier sales keep their rate`;
    },
  },
  approve_payouts: {
    role: "director",
    run: async ({ q, user, input }) => {
      const year = Number(input.year);
      if (!Number.isInteger(year) || year < 2000 || year > Number(today().slice(0, 4))) refuse("Choose a year.");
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
