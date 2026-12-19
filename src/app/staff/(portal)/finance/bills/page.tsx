import { db } from "../../../../../lib/db.ts";
import { canSeeFinance, chart } from "../../../../../lib/finance.ts";
import { covers, naira, today } from "../../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../../lib/session.ts";
import { bookAction } from "../../../actions.ts";
import { ActionForm, field } from "../../../forms.tsx";
import { Area, BankSelect, Text } from "../../../order-forms.tsx";
import { HowPaid, PdfLink, Top } from "../../../pieces.tsx";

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
      {!bills.length && <p className="text-ink/75">No bills yet.</p>}
      <ul className="card-list text-sm">
        {bills.map((b) => {
          const late = !b.paid && !b.voided_at && b.due && b.due < today();
          return (
            <li key={b.id} className={`py-3 ${b.voided_at ? "text-ink/75" : ""}`}>
              <p className="flex flex-wrap justify-between gap-4">
                <span className="font-semibold">{b.supplier}</span>
                <span className="tabular-nums">{naira(Number(b.amount_kobo))}</span>
              </p>
              <p className={late ? "font-medium text-red-800" : "text-ink/75"}>
                {b.number}, {b.category_name.toLowerCase()}, {b.billed}
                {b.description && `, ${b.description}`}.{" "}
                {b.voided_at ? "Voided." : b.paid ? `Paid ${b.paid}${b.method && ` by ${b.method}`}${b.reference && ` ${b.reference}`}.` : `Not paid${b.due ? `, due ${b.due}` : ""}.`}
              </p>
              <PdfLink what="bill" with={{ id: b.id }} small />
              {posts && !b.voided_at && (
                <div className="mt-2 flex flex-wrap gap-6">
                  {!b.paid && (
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
