import { db } from "../../../../../lib/db.ts";
import { canSeeFinance, chart } from "../../../../../lib/finance.ts";
import { covers, has, naira, today } from "../../../../../lib/rules.ts";
import { controls } from "../../../../../lib/controls.ts";
import { bulkAction, moreAction } from "../../../more-actions.ts";
import type { Row } from "../../../../../lib/db.ts";
import { noteRead, requireUser } from "../../../../../lib/session.ts";
import { bookAction } from "../../../actions.ts";
import { ActionForm, field } from "../../../forms.tsx";
import { Area, BankSelect, Text } from "../../../order-forms.tsx";
import { HowPaid, PdfLink, Top } from "../../../pieces.tsx";
import { Empty } from "../../../empty.tsx";

export default async function Bills({ searchParams }: { searchParams: Promise<{ add?: string }> }) {
  const adding = !!(await searchParams).add;
  const user = await requireUser();
  if (!canSeeFinance(user)) return null;
  await noteRead(user, "Opened the bills");
  const { query } = await db();
  const accounts = await chart(query);
  const banks = accounts.filter((a) => a.is_bank);
  const bills = await query(
    `select b.*, b.billed_on::text as billed, b.due_on::text as due, b.paid_on::text as paid, a.name as category_name
     from ops.bills b join ops.accounts a on a.code = b.category
     order by b.paid_on is not null or b.voided_at is not null, coalesce(b.due_on, b.billed_on), b.number limit 300`,
  );
  const posts = covers(user, "accountant");
  const { director_above, both_above, petty_float, petty_custodian } = await controls(query);
  const [{ petty }] = await query("select coalesce(sum(debit - credit), 0)::bigint as petty from ops.journal_lines where account = '1020'");
  const needs = (b: Row) => {
    const amount = Number(b.amount_kobo);
    const by = new Set((b.approvals as Row[]).map((a) => a.role));
    const want = both_above && amount >= both_above ? ["accountant", "director"] : director_above && amount >= director_above ? ["director"] : [];
    return want.filter((r) => !by.has(r));
  };
  const payable = bills.filter((b) => !b.paid && !b.voided_at && !needs(b).length);
  const myRole = has(user, "director") ? "director" : "accountant";
  return (
    <div className="space-y-8">
      <Top title="Bills and expenses"><PdfLink what="bills" /></Top>
      {posts && (
        <details className="card" open={adding}>
          <summary className="row">Record a bill or expense</summary>
          <div className="mt-4">
            <ActionForm key={bills.length} action={bookAction} hidden={{ action: "add_bill" }} submit="Record">
              <div className="grid gap-4 sm:grid-cols-2">
                <Text label="Supplier or who was paid" name="supplier" />
                <label className="block text-sm font-medium">
                  What it is for
                  <select className={field} name="category" defaultValue="">
                    <option value="" disabled>
                      Choose
                    </option>
                    {accounts
                      .filter((a) => a.code === "1200" || (a.type === "expense" && a.code !== "5000"))
                      .map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code === "1200" ? "Goods bought to sell" : a.name}
                        </option>
                      ))}
                  </select>
                </label>
                <Text label="Amount (₦)" name="amount" />
                <Text label="Details (optional)" name="description" />
                <Text label="Date" name="billed_on" type="date" value={today()} />
                <Text label="Due date (optional)" name="due_on" type="date" />
                <BankSelect banks={banks} label="Paid from" empty="Not paid yet" />
                <HowPaid empty="Not paid yet" />
              </div>
            </ActionForm>
          </div>
        </details>
      )}
      {petty_float > 0 && (
        <section className="card flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="heading">Petty cash</h2>
            <p className="text-sm text-ink/75">
              Holds {naira(Number(petty))} of a {naira(petty_float)} float{petty_custodian && `, kept by ${petty_custodian}`}. Pay small expenses from &ldquo;Petty cash&rdquo; when recording a bill; topping up brings it back to the float.
            </p>
          </div>
          {posts && Number(petty) < petty_float && (
            <ActionForm action={moreAction} hidden={{ what: "petty_topup", done: "Topped up." }} submit={`Top up ${naira(petty_float - Number(petty))}`}>
              <BankSelect banks={banks.filter((b) => b.code !== "1020")} label="From" />
            </ActionForm>
          )}
        </section>
      )}
      {posts && payable.length > 1 && (
        <details className="card">
          <summary className="row">Pay several bills at once ({payable.length})</summary>
          <div className="mt-4">
            <ActionForm action={bulkAction} hidden={{ what: "pay_bill" }} submit="Pay the ticked bills">
              <ul className="divide-y divide-line text-sm">
                {payable.map((b) => (
                  <li key={b.id}>
                    <label className="flex items-center gap-3 py-2.5">
                      <input type="checkbox" name="ids" value={b.id} />
                      <span className="flex-1"><b>{b.supplier}</b> {b.number}{b.due && `, due ${b.due}`}</span>
                      <span className="tabular-nums">{naira(Number(b.amount_kobo))}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <Text label="Date paid" name="paid_on" type="date" value={today()} />
              <BankSelect banks={banks} label="Paid from" />
              <HowPaid />
            </ActionForm>
          </div>
        </details>
      )}
      {!bills.length && <Empty>No bills yet.</Empty>}
      <ul className="card-list text-sm">
        {bills.map((b) => {
          const late = !b.paid && !b.voided_at && b.due && b.due < today();
          return (
            <li key={b.id} className={`py-3 ${b.voided_at ? "text-ink/75" : ""}`}>
              <p className="flex flex-wrap justify-between gap-4">
                <span className="font-semibold">{b.supplier}</span>
                <span className="tabular-nums">{naira(Number(b.amount_kobo))}</span>
              </p>
              <p className={late ? "font-medium text-danger" : "text-ink/75"}>
                {b.number}, {b.category_name.toLowerCase()}, {b.billed}
                {b.description && `, ${b.description}`}.{" "}
                {b.voided_at ? "Voided." : b.paid ? `Paid ${b.paid}${b.method && ` by ${b.method}`}${b.reference && ` ${b.reference}`}.` : `Not paid${b.due ? `, due ${b.due}` : ""}.`}
              </p>
              {!b.paid && !b.voided_at && (b.approvals as Row[]).length > 0 && (
                <p className="text-leaf">Approved by {(b.approvals as Row[]).map((a) => `${a.name} (${a.role})`).join(" and ")}.</p>
              )}
              {!b.paid && !b.voided_at && needs(b).length > 0 && (
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  <span className="badge bg-note">Needs approval from the {needs(b).join(" and the ")}</span>
                  {needs(b).includes(myRole) && (
                    <ActionForm action={moreAction} hidden={{ what: "approve_bill", bill_id: b.id, done: "Approved." }} submit="Approve" />
                  )}
                </div>
              )}
              <PdfLink what="bill" with={{ id: b.id }} small />
              {posts && !b.voided_at && (
                <div className="mt-2 flex flex-wrap gap-6">
                  {!b.paid && !needs(b).length && (
                    <details>
                      <summary className="more">Record payment</summary>
                      <div className="mt-3">
                        <ActionForm action={bookAction} hidden={{ action: "pay_bill", bill_id: b.id }} submit="Bill is paid">
                          <Text label="Date paid" name="paid_on" type="date" value={today()} />
                          <BankSelect banks={banks} label="Paid from" />
                          <HowPaid />
                        </ActionForm>
                      </div>
                    </details>
                  )}
                  <details>
                    <summary className="more">Void</summary>
                    <div className="mt-3">
                      <ActionForm action={bookAction} hidden={{ action: "void_bill", bill_id: b.id }} submit="Void this bill" tone="danger">
                        <Area label="Reason" name="note" />
                      </ActionForm>
                    </div>
                  </details>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
