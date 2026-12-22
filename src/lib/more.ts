// Operations and controls: customers, messages, saved orders, notices, targets, cover, lent roles,
// returns, bill approvals, the year-end close and petty cash. Each action returns a line for the audit log.
import { anonymize, editsCustomers, saveCustomer } from "./customers.ts";
import { controls, saveControls, type Controls } from "./controls.ts";
import type { Database, Query, Row } from "./db.ts";
import { date, optional, refuse, text, type Input } from "./input.ts";
import { bankAccount, entryDate, nextNumber, post, reverse } from "./ledger.ts";
import { ALERTS, DIRECTOR_MUST, notify, type Alert } from "./notify.ts";
import { ROLES, STATUSES, has, naira, parseNaira, parseQuantity, today, type Role, type Status, type User } from "./rules.ts";

type Context = { q: Query; user: User; input: Input };
type Action = { who: (user: User) => boolean; run: (c: Context) => Promise<string> };

const director = (u: User) => has(u, "director");
const money = (u: User) => has(u, "accountant", "director");
const anyone = () => true;
const kobo = (value = "", label = "amount") => parseNaira(value) || refuse(`Enter a valid ${label}.`);

async function orderRow(q: Query, id: string) {
  const [order] = await q("select * from ops.orders where id::text = $1 for update", [id]);
  return order ?? refuse("That order was not found.");
}

async function staff(q: Query, id: string) {
  const [person] = await q("select id, name, role from ops.users where id::text = $1 and active", [id]);
  return person ?? refuse("Choose a member of staff.");
}

const ACTIONS: Record<string, Action> = {
  // ---------- customers ----------
  save_customer: {
    who: editsCustomers,
    run: async ({ q, input }) => `Saved the customer ${(await saveCustomer(q, input)).name}`,
  },
  bin_customer: {
    who: director,
    run: async ({ q, input }) => {
      const [c] = await q("update ops.customers set deleted_at = now() where id::text = $1 and deleted_at is null returning name", [input.customer_id ?? ""]);
      return c ? `Moved the customer ${c.name} to the recycle bin` : refuse("That customer was not found.");
    },
  },
  restore_customer: {
    who: director,
    run: async ({ q, input }) => {
      const [c] = await q("update ops.customers set deleted_at = null where id::text = $1 and deleted_at is not null returning name", [input.customer_id ?? ""]);
      return c ? `Brought back the customer ${c.name} from the recycle bin` : refuse("That customer was not found.");
    },
  },
  anonymize_customer: {
    who: director,
    run: async ({ q, input }) => {
      if ((input.confirm ?? "").trim().toUpperCase() !== "REMOVE") refuse("Type REMOVE to confirm.");
      return `Removed the personal details of the customer ${await anonymize(q, input.customer_id ?? "")}, at their request`;
    },
  },

  // ---------- products in the recycle bin ----------
  bin_product: {
    who: director,
    run: async ({ q, input }) => {
      const [p] = await q("update ops.products set deleted_at = now(), active = false, public_visible = false where id::text = $1 and deleted_at is null returning name", [input.product_id ?? ""]);
      return p ? `Moved the product ${p.name} to the recycle bin` : refuse("That product was not found.");
    },
  },
  restore_product: {
    who: director,
    run: async ({ q, input }) => {
      const [p] = await q("update ops.products set deleted_at = null, active = true where id::text = $1 and deleted_at > now() - interval '30 days' returning name", [input.product_id ?? ""]);
      return p ? `Brought back the product ${p.name}` : refuse("Only products binned in the last 30 days can be brought back.");
    },
  },

  // ---------- messages on an order ----------
  message: {
    who: anyone,
    run: async ({ q, user, input }) => {
      const order = await orderRow(q, input.order_id ?? "");
      const body = text(input, "body", "A message", 2000);
      await q("insert into ops.order_messages (order_id, user_id, user_name, role, body) values ($1,$2,$3,$4,$5)", [order.id, user.id, user.name, user.role, body]);
      const users = [order.submitted_by, order.attributed_to].filter(Boolean);
      await notify(q, { users, roles: ["director", "marketing_manager", "accountant"], except: user.id }, "message",
        `${user.name} on ${order.number} (${order.customer_name}): ${body.slice(0, 140)}`, `/staff/orders/${order.id}#messages`);
      return `Wrote on ${order.number}`;
    },
  },

  // ---------- saved and monthly orders ----------
  save_template: {
    who: (u) => has(u, "marketing_manager", "director"),
    run: async ({ q, user, input }) => {
      const order = await orderRow(q, input.order_id ?? "");
      if (!order.customer_id) refuse("This order has no customer record.");
      const [list] = await q("select content from ops.documents where order_id = $1 and kind = 'item_list' order by version desc limit 1", [order.id]);
      const items = list
        ? (JSON.parse(list.content).items as Row[]).map(({ product, quantity, unit }) => ({ product, quantity, unit }))
        : JSON.parse(order.requested_items);
      const day = input.day_of_month ? Number(input.day_of_month) : null;
      if (day !== null && !(Number.isInteger(day) && day >= 1 && day <= 28)) refuse("Choose a day of the month from 1 to 28.");
      const name = optional(input, "name", 80) || `${order.customer_name}, usual order`;
      await q(
        "insert into ops.order_templates (name, customer_id, items, fulfilment, address, day_of_month, created_by) values ($1,$2,$3,$4,$5,$6,$7)",
        [name, order.customer_id, JSON.stringify(items), order.fulfilment, order.address, day, user.id],
      );
      return `Saved "${name}" from ${order.number}${day ? `, drafted again on day ${day} of every month` : ""}`;
    },
  },
  end_template: {
    who: (u) => has(u, "marketing_manager", "director"),
    run: async ({ q, input }) => {
      const [t] = await q("update ops.order_templates set active = false where id::text = $1 returning name", [input.template_id ?? ""]);
      return t ? `Removed the saved order "${t.name}"` : refuse("That saved order was not found.");
    },
  },

  // ---------- notices and alerts ----------
  post_notice: {
    who: director,
    run: async ({ q, user, input }) => {
      const body = text(input, "body", "The notice", 400);
      const days = Number(input.days || 7);
      if (!(days >= 1 && days <= 60)) refuse("Show it for 1 to 60 days.");
      await q("insert into ops.announcements (body, ends_at, created_by) values ($1, now() + make_interval(days => $2), $3)", [body, days, user.id]);
      return `Posted a notice to all staff: ${body}`;
    },
  },
  end_notice: {
    who: director,
    run: async ({ q, input }) => {
      await q("update ops.announcements set ends_at = now() where id::text = $1", [input.notice_id ?? ""]);
      return "Took down a notice";
    },
  },
  dismiss_notice: {
    who: anyone,
    run: async ({ q, user, input }) => {
      await q("insert into ops.dismissals (announcement_id, user_id) select id, $2 from ops.announcements where id::text = $1 on conflict do nothing", [input.notice_id ?? "", user.id]);
      return "";
    },
  },
  read_alerts: {
    who: anyone,
    run: async ({ q, user }) => {
      await q("update ops.notifications set read_at = now() where user_id = $1 and read_at is null", [user.id]);
      return "";
    },
  },
  alert_choices: {
    who: anyone,
    run: async ({ q, user, input }) => {
      const off = (Object.keys(ALERTS) as Alert[]).filter((k) => input[`alert_${k}`] !== "on" && !(has(user, "director") && DIRECTOR_MUST.includes(k)));
      await q("update ops.users set muted = $2 where id = $1", [user.id, off]);
      return `Changed their alerts: off for ${off.map((k) => ALERTS[k].toLowerCase()).join(", ") || "nothing"}`;
    },
  },

  // ---------- targets ----------
  set_target: {
    who: director,
    run: async ({ q, input }) => {
      const person = await staff(q, input.user_id ?? "");
      const period = (input.period ?? "").trim().toUpperCase();
      if (!/^\d{4}-(0[1-9]|1[0-2]|Q[1-4])$/.test(period)) refuse("Choose a month, such as 2026-12, or a quarter, such as 2026-Q4.");
      if (!input.amount?.trim()) {
        await q("delete from ops.targets where user_id = $1 and period = $2", [person.id, period]);
        return `Removed the ${period} target for ${person.name}`;
      }
      const amount = kobo(input.amount, "target");
      await q("insert into ops.targets (user_id, period, amount_kobo) values ($1,$2,$3) on conflict (user_id, period) do update set amount_kobo = excluded.amount_kobo", [person.id, period, amount]);
      return `Set the ${period} sales target for ${person.name} at ${naira(amount)}`;
    },
  },

  // ---------- away, stand-in signer and lent roles ----------
  set_away: {
    who: anyone,
    run: async ({ q, user, input }) => {
      if (input.clear === "1") {
        await q("update ops.users set away_from = null, away_until = null, away_alternate = null where id = $1", [user.id]);
        return "Marked themselves back at work";
      }
      const from = date(input, "away_from", "first day away");
      const until = date(input, "away_until", "last day away");
      if (until < from) refuse("The last day must be after the first.");
      const alternate = await staff(q, input.alternate ?? "");
      if (alternate.id === user.id) refuse("Choose someone else to cover.");
      await q("update ops.users set away_from = $2, away_until = $3, away_alternate = $4 where id = $1", [user.id, from, until, alternate.id]);
      await notify(q, { users: [alternate.id] }, "message", `${user.name} is away ${from} to ${until}. You are covering for them.`, "/staff");
      return `Marked themselves away ${from} to ${until}, covered by ${alternate.name}`;
    },
  },
  set_signer: {
    who: director,
    run: async ({ q, user, input }) => {
      const person = await staff(q, input.user_id ?? "");
      if (input.clear === "1") {
        await q("update ops.users set signer_from = null, signer_until = null, signs_for = null where id = $1", [person.id]);
        return `Ended ${person.name}'s signing for the director`;
      }
      if (person.role === "director") refuse("Choose someone who is not a director.");
      const from = date(input, "from", "first day");
      const until = date(input, "until", "last day");
      if (until < from || until > new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10)) refuse("Choose a last day after the first and within 90 days.");
      await q(
        "update ops.users set signer_from = $2::date, signer_until = ($3::date + 1)::timestamptz, signs_for = $4 where id = $1",
        [person.id, from, until, user.id],
      );
      await notify(q, { users: [person.id] }, "security", `You may sign on behalf of ${user.name} from ${from} to ${until}.`, "/staff");
      return `Let ${person.name} sign on behalf of the director from ${from} to ${until}`;
    },
  },
  grant_role: {
    who: director,
    run: async ({ q, user, input }) => {
      const person = await staff(q, input.user_id ?? "");
      const role = input.role as Role;
      if (!Object.hasOwn(ROLES, role) || role === "director") refuse("Choose a role other than director.");
      const from = date(input, "from", "first day");
      const until = date(input, "until", "last day");
      if (until < from || until > new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10)) refuse("A lent role lasts at most 30 days.");
      const reason = text(input, "reason", "A reason", 300);
      await q(
        "insert into ops.grants (user_id, role, starts_at, ends_at, reason, granted_by) values ($1,$2,$3::date,($4::date + 1)::timestamptz,$5,$6)",
        [person.id, role, from, until, reason, user.id],
      );
      await notify(q, { roles: ["director"], users: [person.id] }, "security", `${person.name} has the ${ROLES[role]} role from ${from} to ${until}: ${reason}`, "/staff/settings");
      return `LENT A ROLE: ${person.name} is also ${ROLES[role]} from ${from} to ${until}. Reason: ${reason}`;
    },
  },
  end_grant: {
    who: director,
    run: async ({ q, input }) => {
      const [g] = await q(
        "update ops.grants g set ended_at = now() from ops.users u where u.id = g.user_id and g.id::text = $1 and g.ended_at is null returning u.name, g.role",
        [input.grant_id ?? ""],
      );
      return g ? `Ended ${g.name}'s lent ${ROLES[g.role as Role]} role` : refuse("That lent role has already ended.");
    },
  },

  // ---------- the director's settings ----------
  save_controls: {
    who: director,
    run: async ({ q, input }) => {
      const ips = (input.director_ips ?? "").split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
      if (ips.some((ip) => !/^[0-9a-f.:]{3,45}$/i.test(ip))) refuse("Enter connection addresses such as 102.89.45.10, separated by commas.");
      const sla: Partial<Record<Status, number>> = {};
      for (const status of Object.keys(STATUSES) as Status[]) {
        const v = input[`sla_${status}`];
        if (v === undefined || v === "") continue;
        const hours = Number(v);
        if (!(hours > 0 && hours <= 720)) refuse(`Enter hours between 1 and 720 for ${STATUSES[status]}.`);
        sla[status] = hours;
      }
      const years = Number(input.retention_years || 7);
      if (!(Number.isInteger(years) && years >= 6 && years <= 20)) refuse("Keep records for 6 to 20 years. Nigerian tax law asks for at least 6.");
      const amount = (key: string) => (input[key]?.trim() ? kobo(input[key]) : 0);
      const change: Partial<Controls> = {
        director_ips: ips,
        sla_hours: sla,
        retention_years: years,
        director_above: amount("director_above"),
        both_above: amount("both_above"),
        petty_custodian: optional(input, "petty_custodian", 100),
        petty_float: amount("petty_float"),
      };
      if (change.both_above && change.director_above && change.both_above < change.director_above) refuse("The two-person limit must be above the director limit.");
      await saveControls(q, change);
      return `Changed the controls: director logins from ${ips.join(", ") || "anywhere"}; bills from ${naira(change.director_above!)} need the director, from ${naira(change.both_above!)} both; records kept ${years} years`;
    },
  },

  // ---------- bills that need approval ----------
  approve_bill: {
    who: money,
    run: async ({ q, user, input }) => {
      const [bill] = await q("select * from ops.bills where id::text = $1 and voided_at is null and paid_on is null for update", [input.bill_id ?? ""]);
      if (!bill) refuse("That bill was not found or is already paid.");
      const role = has(user, "director") ? "director" : "accountant";
      const approvals = (bill.approvals as Row[]).filter((a) => a.role !== role);
      approvals.push({ role, user: user.id, name: user.name, at: new Date().toISOString() });
      await q("update ops.bills set approvals = $2 where id = $1", [bill.id, JSON.stringify(approvals)]);
      return `Approved ${bill.number} from ${bill.supplier}, ${naira(Number(bill.amount_kobo))}, as ${role}`;
    },
  },

  // ---------- goods brought back ----------
  record_return: {
    who: (u) => has(u, "director", "accountant"),
    run: async ({ q, user, input }) => {
      const order = await orderRow(q, input.order_id ?? "");
      if (!["dispatched", "picked_up", "completed"].includes(order.status)) refuse("Goods can only be returned after they have left the store.");
      const mode = input.mode === "write_off" ? "write_off" : input.mode === "restock" ? "restock" : refuse("Choose whether the goods go back into stock or are written off.");
      const reason = text(input, "reason", "A reason", 500);
      const [list] = await q("select content from ops.documents where order_id = $1 and kind = 'item_list' and status = 'approved' order by version desc limit 1", [order.id]);
      const sold = list ? (JSON.parse(list.content).items as Row[]) : refuse("This order has no approved item list.");
      const earlier = await q("select items from ops.returns where order_id = $1", [order.id]);
      let rows: Row[];
      try {
        rows = JSON.parse(input.items ?? "[]");
      } catch {
        return refuse("The items could not be read.");
      }
      const items = rows
        .filter((r) => String(r.quantity ?? "").trim())
        .map((r) => {
          const line = sold.find((s) => s.product === r.product) ?? refuse(`${r.product} was not on this order.`);
          const milli = parseQuantity(String(r.quantity)) ?? refuse(`${r.product}: enter a valid quantity.`);
          const back = earlier.flatMap((e) => e.items as Row[]).filter((e) => e.product === r.product).reduce((t, e) => t + Number(e.quantity) * 1000, 0);
          if (milli + back > Number(line.quantity) * 1000) refuse(`${r.product}: more is being returned than was sold.`);
          return { product: line.product as string, quantity: String(milli / 1000), unit: line.unit as string };
        });
      if (!items.length) refuse("Enter how many of each item came back.");
      const credit = input.credit?.trim() ? kobo(input.credit, "credit value") : 0;
      const refund = input.refund?.trim() ? kobo(input.refund, "refund") : 0;
      const [{ total }] = await q(
        "select coalesce((select (content::jsonb->>'total')::bigint from ops.documents where order_id = $1 and kind = 'invoice' and status = 'signed' order by version desc limit 1), 0) as total",
        [order.id],
      );
      if (credit > Number(total)) refuse("The credit cannot be more than the invoice.");
      if (refund > credit) refuse("The refund cannot be more than the credit for the goods.");
      const number = await nextNumber(q, "CRN");
      const [ret] = await q(
        "insert into ops.returns (number, order_id, items, mode, refund_kobo, credit_kobo, reason, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id",
        [number, order.id, JSON.stringify(items), mode, refund, credit, reason, user.id],
      );
      const on = await entryDate(q);
      if (credit) {
        await post(q, user, {
          date: on, memo: `Credit note ${number} for ${order.number}, goods returned`, source_type: "return", source_id: order.id,
          payee: order.customer_name, lines: [{ account: "4000", debit: credit }, { account: "1100", credit }],
        });
      }
      if (refund) {
        const account = await bankAccount(q, input.account ?? "");
        const entry = await post(q, user, {
          date: on, memo: `Refund for ${number}, ${order.number}`, source_type: "refund", source_id: order.id,
          payee: order.customer_name, lines: [{ account: "1100", debit: refund }, { account, credit: refund }],
        });
        await q("insert into ops.refunds (order_id, amount_kobo, account, reference, paid_on, recorded_by, entry_id) values ($1,$2,$3,$4,$5,$6,$7)",
          [order.id, refund, account, number, on, user.id, entry]);
      }
      if (mode === "restock") {
        for (const item of items) {
          const [p] = await q(
            `update ops.products set stock = stock + $2::numeric,
               availability = case when availability = 'out' and stock + $2::numeric > 0 then 'in_stock' else availability end
             where lower(name) = lower($1) and exists (select 1 from ops.stock_moves m where m.product_id = ops.products.id and m.order_id is null)
             returning id, stock`,
            [item.product, item.quantity],
          );
          if (p) {
            await q("insert into ops.stock_moves (product_id, change, balance, reason, order_id, created_by) values ($1,$2,$3,$4,$5,$6)",
              [p.id, item.quantity, p.stock, `Returned, ${number}`, order.id, user.id]);
          }
        }
      }
      // Commission comes back in the same share as the money.
      if (credit && Number(total)) await shareBack(q, user, order, credit / Number(total), `Goods returned, ${number}`);
      await q(
        "insert into ops.events (order_id, action, actor_id, actor_name, actor_role, from_status, to_status, note) values ($1,'goods_returned',$2,$3,$6,$4,$4,$5)",
        [order.id, user.id, user.name, order.status, `${number}: ${items.map((i) => `${i.quantity} ${i.unit} ${i.product}`).join(", ")} ${mode === "restock" ? "back into stock" : "written off"}. ${reason}`, has(user, "director") ? "director" : "accountant"],
      );
      void ret;
      return `Recorded return ${number} on ${order.number}: credit ${naira(credit)}, refund ${naira(refund)}, ${mode === "restock" ? "goods back in stock" : "goods written off"}`;
    },
  },

  // ---------- the year-end close ----------
  close_year: {
    who: director,
    run: async ({ q, user, input }) => {
      const year = Number(input.year);
      if (!(Number.isInteger(year) && year >= 2020 && year < Number(today().slice(0, 4)))) refuse("Only a year that has ended can be closed.");
      if ((await q("select 1 from ops.closed_years where year = $1", [year])).length) refuse(`${year} is already closed.`);
      await q("delete from ops.closed_periods where period like $1", [`${year}-%`]);
      const totals = await q(
        `select l.account, sum(l.debit - l.credit)::bigint as net from ops.journal_lines l
         join ops.journal_entries e on e.id = l.entry_id join ops.accounts a on a.code = l.account
         where a.type in ('revenue','expense') and e.date between $1::date and $2::date group by l.account having sum(l.debit - l.credit) <> 0`,
        [`${year}-01-01`, `${year}-12-31`],
      );
      const lines = totals.map((t) => (Number(t.net) > 0 ? { account: t.account, credit: Number(t.net) } : { account: t.account, debit: -Number(t.net) }));
      const profit = -totals.reduce((s, t) => s + Number(t.net), 0);
      if (profit) lines.push(profit > 0 ? { account: "3100", credit: profit } : { account: "3100", debit: -profit });
      const entry = lines.length
        ? await post(q, user, { date: `${year}-12-31`, memo: `Year-end close ${year}: income and costs moved to retained earnings`, source_type: "year_end", source_id: String(year), lines })
        : null;
      for (let m = 1; m <= 12; m++) {
        await q("insert into ops.closed_periods (period, closed_by) values ($1,$2) on conflict do nothing", [`${year}-${String(m).padStart(2, "0")}`, user.id]);
      }
      await q("insert into ops.closed_years (year, entry_id, closed_by) values ($1,$2,$3)", [year, entry, user.id]);
      return `CLOSED THE YEAR ${year}: profit of ${naira(profit)} moved to retained earnings, every month of ${year} locked`;
    },
  },
  reopen_year: {
    who: director,
    run: async ({ q, user, input }) => {
      const year = Number(input.year);
      const reason = text(input, "note", "A reason");
      const [closed] = await q("delete from ops.closed_years where year = $1 returning entry_id", [year]);
      if (!closed) refuse(`${year} is not closed.`);
      await q("delete from ops.closed_periods where period like $1", [`${year}-%`]);
      if (closed.entry_id) await reverse(q, user, [closed.entry_id], `Reopened ${year}: ${reason}`);
      return `REOPENED THE YEAR ${year}: ${reason}`;
    },
  },

  // ---------- petty cash ----------
  petty_topup: {
    who: money,
    run: async ({ q, user, input }) => {
      const { petty_float } = await controls(q);
      if (!petty_float) refuse("Set the petty cash float in Settings first.");
      const [{ balance }] = await q("select coalesce(sum(debit - credit), 0)::bigint as balance from ops.journal_lines where account = '1020'");
      const amount = petty_float - Number(balance);
      if (amount <= 0) refuse(`Petty cash already holds ${naira(Number(balance))}, at or above the float.`);
      const from = await bankAccount(q, input.account ?? "");
      if (from === "1020") refuse("Top up from the bank or cash in hand.");
      await post(q, user, {
        date: today(), memo: `Petty cash topped back up to ${naira(petty_float)}`, source_type: "petty_cash",
        lines: [{ account: "1020", debit: amount }, { account: from, credit: amount }],
      });
      return `Topped up petty cash by ${naira(amount)} to ${naira(petty_float)}`;
    },
  },
};

/** Takes back a share of the commission on a sale, such as a third when a third of the goods come back. */
async function shareBack(q: Query, user: User, order: Row, share: number, reason: string) {
  const open = await q(
    `select * from ops.commission_entries c where order_id = $1 and reversal_of is null and partial_of is null and amount_kobo > 0
       and not exists (select 1 from ops.commission_entries r where r.reversal_of = c.id and r.amount_kobo = -c.amount_kobo)`,
    [order.id],
  );
  const on = await entryDate(q);
  for (const c of open) {
    const amount = Math.round(Number(c.amount_kobo) * Math.min(share, 1));
    if (!amount) continue;
    await q(
      `insert into ops.commission_entries (order_id, invoice_id, user_id, sold_on, year, base_kobo, rate, amount_kobo, reason, partial_of)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [c.order_id, c.invoice_id, c.user_id, on, Number(on.slice(0, 4)), -Math.round(Number(c.base_kobo) * share), c.rate, -amount, reason, c.id],
    );
    await post(q, user, {
      date: on, memo: `Commission taken back, ${reason}`, source_type: "commission", source_id: order.id,
      lines: [{ account: "2300", debit: amount }, { account: "6060", credit: amount }],
    });
  }
}

/** Runs one action inside a transaction and logs it. */
export async function runMore(database: Database, user: User, action: string, input: Input, log: (q: Query, event: string) => Promise<unknown>) {
  const found = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : refuse("Unknown action.");
  if (!found.who(user)) refuse("Your role cannot do this.");
  return database.tx(async (q) => {
    const event = await found.run({ q, user, input });
    if (event) await log(q, event);
    return event;
  });
}

/** What a bill still needs before it can be paid, or "" when it is clear. */
export async function billBlock(q: Query, bill: Row) {
  const { director_above, both_above } = await controls(q);
  const amount = Number(bill.amount_kobo);
  const by = new Set(((bill.approvals ?? []) as Row[]).map((a) => a.role));
  if (both_above && amount >= both_above && !(by.has("director") && by.has("accountant"))) {
    return `${bill.number} is ${naira(amount)}, at or above ${naira(both_above)}: the accountant and the director must both approve it first.`;
  }
  if (director_above && amount >= director_above && !by.has("director")) {
    return `${bill.number} is ${naira(amount)}, at or above ${naira(director_above)}: the director must approve it first.`;
  }
  return "";
}
