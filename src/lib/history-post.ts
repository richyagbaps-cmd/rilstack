import { randomUUID } from "node:crypto";
import { commissionOn, commissionSettings } from "./commission.ts";
import type { Database, Query, Row } from "./db.ts";
import { NO_CHOICES, check, dayBefore, importRow, key, signedNaira, type Choices, type Order } from "./history.ts";
import { refuse } from "./input.ts";
import { financeSettings, nextNumbers } from "./ledger.ts";
import { systemUser } from "./people.ts";
import { SOURCES, lineTotal, naira, type User } from "./rules.ts";
import { canonical, documentHash } from "./workflow.ts";

type Log = (q: Query, event: string) => Promise<unknown>;

/** Thousands of rows in a few statements, so that a whole year fits in one transaction. */
async function insertAll(q: Query, table: string, rows: Row[]) {
  if (!rows.length) return;
  const columns = Object.keys(rows[0]).map((c) => `"${c}"`).join(", ");
  for (let i = 0; i < rows.length; i += 400) {
    await q(`insert into ops.${table} (${columns}) select ${columns} from jsonb_populate_recordset(null::ops.${table}, $1::jsonb)`, [
      JSON.stringify(rows.slice(i, i + 400)),
    ]);
  }
}

/** Debits are positive and credits negative. */
type Posting = {
  date: string; memo: string; source_type: string; source_id: string; payee?: string; method?: string; reference?: string; reverses?: string;
  lines: [string, number][];
};
/** Returns the id of each entry, or null for one that would have been empty. */
async function postAll(q: Query, user: User, importId: string, postings: Posting[]) {
  const ids = postings.map((p) => (p.lines.some(([, n]) => n) ? randomUUID() : null));
  const list = postings.map((p, i) => ({ ...p, id: ids[i]! })).filter((p) => p.id);
  const numbers = await nextNumbers(q, "JNL", list.length);
  const now = new Date().toISOString();
  await insertAll(q, "journal_entries", list.map((p, i) => ({
    id: p.id, number: numbers[i], date: p.date, memo: p.memo, source_type: p.source_type, source_id: p.source_id, posted_by: user.id, posted_at: now,
    payee: p.payee ?? "", method: p.method ?? "", reference: p.reference ?? "", reverses: p.reverses ?? null, import_id: importId,
  })));
  const lines = list.flatMap((p) => p.lines.filter(([, n]) => n).map(([account, n]) => ({ entry_id: p.id, account, debit: Math.max(n, 0), credit: Math.max(-n, 0) })));
  // Line ids come from the table, in the order given.
  for (let i = 0; i < lines.length; i += 800) {
    await q(
      `insert into ops.journal_lines (entry_id, account, debit, credit)
       select (x.l->>'entry_id')::uuid, x.l->>'account', (x.l->>'debit')::bigint, (x.l->>'credit')::bigint
       from jsonb_array_elements($1::jsonb) with ordinality as x(l, n) order by n`,
      [JSON.stringify(lines.slice(i, i + 800))],
    );
  }
  return ids;
}

const SIGNED = "Signed automatically from old records";

/** The whole document goes in together, or nothing does. */
export async function confirmHistory(database: Database, user: User, id: string, log: Log) {
  return database.tx(async (q) => {
    const row = await importRow(q, id);
    const choices = { ...NO_CHOICES, ...row.choices } as Choices;
    const found = await check(q, row.sheets, choices);
    if (!found.ready) refuse(found.ask[0] ?? found.problems[0].text);
    const { orders, paid, settled, resolve, known } = found;
    const system = await systemUser(q);
    const now = new Date().toISOString();

    // People and products that the app does not know yet.
    const people = new Map<string, Row>();
    const newPeople: Row[] = [];
    for (const name of found.names.sellers) {
      const id = resolve.seller(name);
      if (id === "new") {
        const own = randomUUID();
        newPeople.push({ id: own, name, email: `${own}@past.invalid`, role: "field_marketer", password_hash: "-", active: false, historical: true, must_change: false, totp_step: 0, recovery_hashes: [], extra_roles: [], failed_attempts: 0, created_at: now });
      }
      people.set(key(name), id === "new" ? newPeople.at(-1)! : known.users.find((u) => u.id === id)!);
    }
    await insertAll(q, "users", newPeople);
    const products = new Map<string, Row>();
    const newProducts: Row[] = [];
    for (const name of found.names.products) {
      const id = resolve.product(name);
      if (id === "new") {
        // The latest price it was sold at.
        const last = orders.flatMap((o) => o.lines).filter((l) => key(l.product) === key(name)).reduce((a, b) => (b.day >= a.day ? b : a));
        newProducts.push({ id: randomUUID(), name, unit: last.unit, price_kobo: last.price, description: "", category: "", availability: "in_stock", internal_quantity: "", public_visible: false, active: true });
      }
      products.set(key(name), id === "new" ? newProducts.at(-1)! : known.products.find((p) => p.id === id)!);
    }
    await insertAll(q, "products", newProducts);

    const settings = await commissionSettings(q);
    const { vat_percent } = await financeSettings(q);
    const numbers = {
      order: await nextNumbers(q, "ORD", orders.length), list: await nextNumbers(q, "LST", orders.length), invoice: await nextNumbers(q, "INV", orders.length),
      waybill: await nextNumbers(q, "WBL", orders.length), bill: await nextNumbers(q, "BIL", paid.length),
    };
    const rows: Row[] = [];
    const [docs, signatures, events, commission]: Row[][] = [[], [], [], []];
    const postings: Posting[] = [];
    const made = new Map<Order, Row>();

    for (const account of found.accounts) {
      const day = dayBefore(found.first!);
      const [{ before }] = await q(
        "select coalesce(sum(l.debit - l.credit), 0) as before from ops.journal_lines l join ops.journal_entries e on e.id = l.entry_id where l.account = $1 and e.date <= $2::date",
        [account, day],
      );
      const gap = signedNaira(choices.opening[account])! - Number(before);
      postings.push({ date: day, memo: `Opening balance, ${known.accounts.find((a) => a.code === account)!.name}`, source_type: "opening", source_id: row.id, lines: [[account, gap], ["3100", -gap]] });
    }

    for (const [i, o] of orders.entries()) {
      const order = randomUUID();
      const at = (minute: number) => new Date(Date.parse(`${o.day}T09:00:00+01:00`) + minute * 60_000).toISOString();
      const person = people.get(key(o.seller))!;
      const unknown = choices.sellers[key(o.seller)] === "director";
      const items = o.lines.map((l) => {
        const product = products.get(key(l.product))!;
        return { product: product.name as string, quantity: String(l.milli / 1000), unit: (l.unit || product.unit || "") as string, unit_price: l.price, line_total: l.total };
      });
      const goods = items.map(({ product, quantity, unit }) => ({ product, quantity, unit }));
      const phone = o.phone || "Not given";
      const tax = vat_percent ? Math.round((o.total * vat_percent) / (100 + vat_percent)) : 0;
      rows.push({
        id: order, number: numbers.order[i], source: Object.keys(SOURCES).find((s) => SOURCES[s] === person.role) ?? "manager", submitted_by: system.id,
        customer_name: o.customer, customer_phone: phone, fulfilment: o.pickup ? "pickup" : "delivery", address: "",
        notes: o.ref ? `Number in the old records: ${o.ref}` : "", requested_items: JSON.stringify(goods), status: "completed", waiting_since: at(8),
        items_approved_at: at(2), payment_confirmed_at: at(3), released_at: at(5), created_at: at(0), refund_due: false, attributed_to: person.id,
        attribution_note: unknown ? `The old records say "${o.seller}", who is not known, so it was given to the director.` : "", attribution_locked_at: at(0),
        sold_on: o.day, import_id: row.id,
      });
      made.set(o, rows[i]);

      const bodies: [string, string, object, string, number][] = [
        ["item_list", numbers.list[i], { items, total: o.total }, "approved", 1],
        ["invoice", numbers.invoice[i], {
          order: numbers.order[i], item_list: `${numbers.list[i]} v1`, bill_to: o.customer, bill_address: "", notes: "", items, total: o.total, ...(tax && { tax, vat_percent }),
        }, "signed", 4],
        ["waybill", numbers.waybill[i], {
          order: numbers.order[i], method: o.pickup ? "pickup" : "delivery", customer_name: o.customer, customer_phone: phone, address: "", items: goods,
          person: "Not recorded", person_phone: "not recorded", vehicle: "", notes: "",
        }, "signed", 6],
      ];
      const [list, invoice, waybill] = bodies.map(([kind, number, content, status, minute]) => {
        const body = canonical(content);
        return { id: randomUUID(), order_id: order, kind, version: 1, number, content: body, hash: documentHash(kind, number, 1, body), status, created_by: system.id, created_at: at(minute) };
      });
      docs.push(list, invoice, waybill);
      for (const d of [invoice, waybill]) {
        signatures.push({
          id: randomUUID(), document_id: d.id, version: 1, hash: d.hash, signer_id: system.id, signer_name: system.name, signed_at: d.created_at,
          signer_role: "migration", auth_method: "migration", ip: "", user_agent: "",
        });
      }
      const left = o.pickup ? "picked_up" : "dispatched";
      const steps: [string, string, typeof list | null, string][] = [
        ["submitted", "submitted", null, `From ${row.file_name}. Sale brought by ${person.name}`], ["accepted", "accepted", null, ""],
        ["item_list_approved", "items_approved", list, ""], ["payment_confirmed", "payment_confirmed", null, ""], ["invoice_signed", "invoice_signed", invoice, SIGNED],
        ["invoice_recorded", "invoice_recorded", null, ""], ["waybill_signed", "waybill_signed", waybill, SIGNED], [left, left, null, ""], ["completed", "completed", null, ""],
      ];
      for (const [n, [action, to, doc, note]] of steps.entries()) {
        events.push({
          order_id: order, action, actor_id: system.id, actor_name: system.name, actor_role: "director", from_status: steps[n - 1]?.[1] ?? null, to_status: to, note,
          document_id: doc?.id ?? null, doc_kind: doc?.kind ?? null, doc_version: doc?.version ?? null, doc_hash: doc?.hash ?? null, created_at: at(n), ip: "",
        });
      }

      postings.push({ date: o.day, memo: `Invoice ${invoice.number}, ${o.customer}`, source_type: "invoice", source_id: order, lines: [["1100", o.total], ["4000", tax - o.total], ["2200", -tax]] });
      const cost = o.lines.reduce((sum, l, n) => {
        const product = products.get(key(l.product))!;
        const unit = key(items[n].unit);
        const size = unit === key(product.unit ?? "") ? 1 : unit === "kg" ? Number(product.unit_kg ?? 0) : 0;
        return product.cost_kobo && size ? sum + Math.round(lineTotal(l.milli, Number(product.cost_kobo)) / size) : sum;
      }, 0);
      postings.push({ date: o.day, memo: `Goods for ${numbers.order[i]}`, source_type: "goods", source_id: order, lines: [["5000", cost], ["1200", -cost]] });
      const earned = choices.commission ? commissionOn(settings, { total: o.total, tax }, person as User) : null;
      if (earned) {
        commission.push({
          id: randomUUID(), order_id: order, invoice_id: invoice.id, user_id: person.id, sold_on: o.day, year: Number(o.day.slice(0, 4)), base_kobo: earned.base,
          rate: earned.rate, amount_kobo: earned.amount, reason: "", migration: true, created_at: now,
        });
        postings.push({ date: o.day, memo: `Commission on ${invoice.number}, ${person.name}`, source_type: "commission", source_id: order, lines: [["6060", earned.amount], ["2300", -earned.amount]] });
      }
    }
    await insertAll(q, "orders", rows);
    await insertAll(q, "documents", docs);
    await insertAll(q, "signatures", signatures);
    await insertAll(q, "events", events);
    await insertAll(q, "commission_entries", commission);

    const bills: Row[] = paid.map((p, i) => ({
      id: randomUUID(), number: numbers.bill[i], supplier: p.payee, description: p.details, category: resolve.category(p.category), amount_kobo: p.amount, billed_on: p.day,
      paid_on: p.day, created_by: user.id, created_at: now, method: p.method, reference: p.reference, paid_from: resolve.account(p.account, p.method),
      cleared_on: p.method === "cheque" ? p.cleared : null, import_id: row.id,
    }));
    await insertAll(q, "bills", bills);
    for (const b of bills) {
      postings.push({ date: b.paid_on, memo: `${b.supplier}, ${b.number}${b.description && `: ${b.description}`}`, source_type: "bill", source_id: b.id, lines: [[b.category, b.amount_kobo], ["2000", -b.amount_kobo]] });
      postings.push({
        date: b.paid_on, memo: `Paid ${b.supplier}, ${b.number}`, source_type: "bill_payment", source_id: b.id, payee: b.supplier, method: b.method, reference: b.reference,
        lines: [["2000", b.amount_kobo], [b.paid_from, -b.amount_kobo]],
      });
    }

    // One transfer can pay for several sales, but the app keeps each reference once.
    const seen = new Map(
      (await q("select method, lower(reference) as reference from ops.payments where voided_at is null and reference <> ''")).map((p) => [`${p.method}|${p.reference}`, 1]),
    );
    const payments = settled.map((s) => {
      const mark = `${s.method}|${s.reference.toLowerCase()}`;
      const times = (seen.get(mark) ?? 0) + 1;
      seen.set(mark, times);
      return {
        id: randomUUID(), order_id: made.get(s.order)!.id as string, amount_kobo: s.amount, method: s.method, paid_on: s.day, recorded_by: user.id,
        reference: s.reference && times > 1 ? `${s.reference} (part ${times})` : s.reference, created_at: made.get(s.order)!.payment_confirmed_at as string,
        account: resolve.account(s.account, s.method),
      };
    });
    const entries = await postAll(q, user, row.id, [
      ...postings,
      ...payments.map((p, i): Posting => ({
        date: p.paid_on, memo: `Payment for ${made.get(settled[i].order)!.number}, ${settled[i].order.customer}`, source_type: "payment", source_id: p.order_id,
        method: p.method, reference: p.reference, lines: [[p.account, p.amount_kobo], ["1100", -p.amount_kobo]],
      })),
    ]);
    await insertAll(q, "payments", payments.map((p, i) => ({ ...p, entry_id: entries[postings.length + i] })));

    const result = {
      ...found.totals, commission: commission.reduce((t, c) => t + c.amount_kobo, 0), first: found.first, last: found.last, notes: found.notes,
      people: newPeople.map((p) => p.name), products: newProducts.map((p) => p.name), product_ids: newProducts.map((p) => p.id),
    };
    await q("update ops.data_imports set status = 'confirmed', result = $2::jsonb, confirmed_by = $3, confirmed_at = now() where id = $1", [row.id, JSON.stringify(result), user.id]);
    const [director] = await q("select name from ops.users where role = 'director' and active order by created_at limit 1");
    const event =
      `Brought in old records from ${row.file_name}: ${result.sales} sales worth ${naira(result.sold)}, ${result.payments} payments of ${naira(result.spent)}, commission ${naira(result.commission)}. ` +
      `Their invoices and waybills were signed automatically (migration) for ${director?.name ?? "the director"}`;
    await log(q, event);
    return event;
  });
}

/** Takes a whole import back out: every entry is reversed on its own day, and every sale and payment is cancelled. */
export async function undoHistory(database: Database, user: User, id: string, reason: string, log: Log) {
  return database.tx(async (q) => {
    const row = await importRow(q, id, "confirmed");
    const later = await q(
      `select distinct o.number from ops.orders o join ops.payments p on p.order_id = o.id join ops.journal_entries e on e.id = p.entry_id
       where o.import_id = $1 and p.voided_at is null and e.import_id is null limit 5`,
      [row.id],
    );
    if (later.length) refuse(`Payments were recorded on ${later.map((o) => o.number).join(", ")} after the import. Void those first.`);
    const entries = await q(
      `select e.*, e.date::text as day, (select json_agg(json_build_array(l.account, l.credit - l.debit) order by l.id) from ops.journal_lines l where l.entry_id = e.id) as lines
       from ops.journal_entries e where e.reverses is null and not exists (select 1 from ops.journal_entries r where r.reverses = e.id)
         and (e.import_id = $1 or (e.source_type = 'commission' and e.source_id in (select id::text from ops.orders where import_id = $1)))
       order by e.date, e.number`,
      [row.id],
    );
    const closed = await q("select period from ops.closed_periods where period = any($1) order by 1", [[...new Set(entries.map((e) => e.day.slice(0, 7)))]]);
    if (closed.length) refuse(`The books for ${closed.map((c) => c.period).join(", ")} are closed. Open them again first.`);
    await q(
      `update ops.statement_lines set journal_line_id = null where journal_line_id in
         (select l.id from ops.journal_lines l join ops.journal_entries e on e.id = l.entry_id where e.import_id = $1)`,
      [row.id],
    );
    await postAll(q, user, row.id, entries.map((e) => ({
      date: e.day, memo: `Import undone (reverses ${e.number})`, source_type: e.source_type, source_id: e.source_id, payee: e.payee, method: e.method,
      reference: e.reference, reverses: e.id, lines: (e.lines as [string, number][]).map(([account, n]) => [account, Number(n)]),
    })));
    const ours = "select id from ops.orders where import_id = $1";
    await q(
      `insert into ops.commission_entries (order_id, invoice_id, user_id, sold_on, year, base_kobo, rate, amount_kobo, reversal_of, reason, migration)
       select c.order_id, c.invoice_id, c.user_id, c.sold_on, c.year, -c.base_kobo, c.rate, -c.amount_kobo, c.id, 'Import undone', true from ops.commission_entries c
       where c.order_id in (${ours}) and c.reversal_of is null and not exists (select 1 from ops.commission_entries r where r.reversal_of = c.id)`,
      [row.id],
    );
    await q(`update ops.payments set voided_at = now() where voided_at is null and order_id in (${ours})`, [row.id]);
    await q(
      `insert into ops.events (order_id, action, actor_id, actor_name, actor_role, from_status, to_status, note)
       select id, 'import_undone', $2, $3, $4, status, 'cancelled', $5 from ops.orders where import_id = $1 and status <> 'cancelled'`,
      [row.id, user.id, user.name, user.role, reason],
    );
    await q("update ops.orders set status = 'cancelled', waiting_since = now() where import_id = $1", [row.id]);
    await q("update ops.bills set voided_at = now() where import_id = $1 and voided_at is null", [row.id]);
    await q("update ops.products set active = false where id::text = any($1) and not public_visible", [row.result?.product_ids ?? []]);
    await q("update ops.data_imports set status = 'rolled_back', rolled_back_at = now() where id = $1", [row.id]);
    const event = `Undid the import of ${row.file_name}: ${reason}`;
    await log(q, event);
    return event;
  });
}
