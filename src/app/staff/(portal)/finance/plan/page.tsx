import { db } from "../../../../../lib/db.ts";
import { canSeeFinance } from "../../../../../lib/finance.ts";
import { planTotals, unitCost, type Plan } from "../../../../../lib/practice.ts";
import { naira } from "../../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../../lib/session.ts";

const money = (amount: number) => naira(Math.round(amount) * 100).replace(/\.00$/, "");
const percent = (part: number, whole: number) => `${((part / whole) * 100).toFixed(0)}%`;

function Table({ head, rows, foot }: { head: string[]; rows: string[][]; foot?: string[] }) {
  const side = (i: number) => (i ? "pl-4 text-right" : "text-left");
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full whitespace-nowrap text-sm tabular-nums">
        <thead>
          <tr className="border-b border-ink/40">
            {head.map((h, i) => (
              <th key={i} className={`py-2 font-medium ${side(i)}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r} className="border-b border-ink/10">
              {row.map((value, i) => (
                <td key={i} className={`py-2 ${side(i)}`}>
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {foot && (
          <tfoot>
            <tr className="font-bold">
              {foot.map((value, i) => (
                <td key={i} className={`py-2 ${side(i)}`}>
                  {value}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

export default async function PlanPage() {
  const user = await requireUser();
  if (!canSeeFinance(user)) return null;
  const [saved] = await (await db()).query("select value from ops.settings where key = 'plan'");
  if (!saved) return <p className="card">No business plan has been loaded yet.</p>;
  await noteRead(user, "Opened the business plan");
  const plan = saved.value as Plan;
  const now = planTotals(plan);
  const document = planTotals({ ...plan, uplift: 0 });
  const payback = (t: typeof now) => (t.payback ? `${t.payback.toFixed(1)} months` : "Never");
  const compare: [string, (t: typeof now) => string][] = [
    ["Sales", (t) => money(t.revenue)],
    ["Cost of the goods, landed", (t) => money(t.landed)],
    ["Running costs", (t) => money(t.monthly * 12)],
    ["Profit before wear and tax", (t) => money(t.profit)],
    ["Wear on plant and equipment", () => money(plan.depreciation)],
    ["Tax", (t) => money(t.tax)],
    ["Profit after tax", (t) => money(t.afterTax)],
    ["Time to earn back the launch money", payback],
  ];
  return (
    <div className="space-y-8">
      <div>
        <h1 className="title">Business plan</h1>
        <p className="mt-2 max-w-2xl">
          From your cost and profit document, for {plan.year}. These are plans, not results: they assume every carton and bag is
          sold at full price.
        </p>
      </div>
      <dl className="grid gap-4 sm:grid-cols-3">
        {[
          ["Sales in a year", money(now.revenue), "bg-mint"],
          ["Profit after tax", money(now.afterTax), "bg-maize"],
          ["Launch money earned back in", payback(now), "bg-white"],
        ].map(([label, value, colour]) => (
          <div key={label} className={`rounded-[2rem] p-6 ${colour}`}>
            <dt>{label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {plan.uplift > 0 && (
      <section className="card min-w-0">
        <h2 className="heading">What the {percent(plan.uplift, 1)} price rise does</h2>
        <Table
          head={["For one year", "Document prices", "Your prices"]}
          rows={compare.map(([label, value]) => [label, value(document), value(now)])}
        />
      </section>
      )}
      <section className="card min-w-0">
        <h2 className="heading">Each product</h2>
        <Table
          head={["Product", "Costs us", "Sells at", "Profit each", "Margin", "Shipments", "Sold in a year", "Profit in a year"]}
          rows={now.each.map((p) => [
            `${p.name} (${p.unit})`, money(unitCost(p)), money(p.price), money(p.price - unitCost(p)),
            percent(p.price - unitCost(p), p.price), String(p.shipments), p.sold.toLocaleString("en-NG"), money(p.profit),
          ])}
          foot={["All", "", "", "", percent(now.revenue - now.landed, now.revenue), "", "", money(now.revenue - now.landed)]}
        />
        <p className="soft mt-3 text-sm">
          Costs are spread over what is left to sell after test samples. Changing a price on the Products page does not change this plan.
        </p>
      </section>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="card min-w-0">
          <h2 className="heading">Running costs each month</h2>
          <Table head={["Cost", "Amount"]} rows={plan.monthly.map((m) => [m.name, money(m.amount)])} foot={["Total", money(now.monthly)]} />
        </section>
        <section className="card min-w-0">
          <h2 className="heading">Money needed to launch</h2>
          <Table head={["For", "Amount"]} rows={plan.launch.map((l) => [l.name, money(l.amount)])} foot={["Total", money(now.funding)]} />
        </section>
      </div>
    </div>
  );
}
