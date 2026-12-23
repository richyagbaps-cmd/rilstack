import Link from "next/link";
import { owed, stockList } from "../../lib/stock.ts";
import type { Query, Row } from "../../lib/db.ts";
import { overview } from "../../lib/finance.ts";
import { ROLES, STATUSES, naira, type Role, type Status } from "../../lib/rules.ts";
import { billsDue, byStage, lateOrders, lowStock, targetProgress } from "../../lib/kpi.ts";
import { nextFor } from "../../lib/workflow.ts";
import { Icon } from "./drawings.tsx";
import { OrderList } from "./order-list.tsx";

const JOBS: [string, string, string][] = [
  ["New order", "/staff/orders/new", "/staff/orders/new"],
  ["Record a bill", "/staff/finance/bills?add=1", "bill"],
  ["Post to the books", "/staff/finance/journal?add=1", "journal"],
  ["Add a bank statement", "/staff/finance/bank?add=1", "bank"],
  ["Add a product", "/staff/products#add", "/staff/products"],
  ["Add staff", "/staff/team#add", "/staff/team"],
  ["See sales and reports", "/staff/reports", "/staff/reports"],
  ["Download financial report", "/staff/finance#report", "/staff/reports"],
  ["Pay commission", "/staff/commission", "/staff/commission"],
  ["Bring in old records", "/staff/finance/import", "records"],
  ["Change the website", "/staff/site", "/staff/site"],
];
const MARK: Record<string, string> = {
  "Cash and bank": "bank", "Customers owe": "/staff/customers", "Sales today": "/staff/reports", "Sales this month": "/staff/reports",
  "Sales this year": "/staff/reports", "Net profit this month": "/staff/finance", "Commission we owe": "/staff/commission", "Bills due this week": "bill",
};
const SHOWN = ["Sales today", "Sales this month", "Sales this year", "Cash and bank", "Customers owe", "Commission we owe", "Net profit this month"];

/** The director's shortcuts and money at a glance. */
export async function DirectorTop({ query }: { query: Query }) {
  const { cards, alerts } = await overview(query);
  const [late, low, due, stages, targets, [check], [unmatched], stock, promised] = await Promise.all([
    lateOrders(query), lowStock(query), billsDue(query), byStage(query), targetProgress(query),
    query("select value from ops.settings where key = 'backup_check'"),
    query("select count(*)::int as n from ops.statement_lines where journal_line_id is null"),
    stockList(query), owed(query),
  ]);
  const most = Math.max(1, ...stages.map((s) => s.n));
  const dueTotal = due.reduce((t, b) => t + Number(b.amount_kobo), 0);
  const warnings = [
    ...(check && !check.value.ok ? [`The last backup restore test FAILED: ${check.value.problem}`] : []),
    ...(!check ? ["No backup restore test has run yet. It runs on the office computer once a month."] : []),
    ...alerts,
  ];
  void unmatched;
  return (
    <>
      <section>
        <h2 className="heading">At a glance</h2>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {cards.filter(([label]) => SHOWN.includes(label)).map(([label, value, href]) => (
            <div key={label} className="stat">
              <span className="icon-tile absolute right-4 top-4 hidden h-8 w-8 items-center justify-center rounded-lg sm:flex" aria-hidden="true"><Icon name={MARK[label] ?? "/staff/reports"} className="h-4 w-4" /></span>
              <dt>{label}</dt>
              <dd><Link className="hover:underline" href={href}>{typeof value === "number" ? naira(value) : value}</Link></dd>
            </div>
          ))}
          <div className="stat">
            <span className="icon-tile absolute right-4 top-4 hidden h-8 w-8 items-center justify-center rounded-lg sm:flex" aria-hidden="true"><Icon name="bill" className="h-4 w-4" /></span>
            <dt>Bills due this week</dt>
            <dd><Link className="hover:underline" href="/staff/finance/bills">{naira(dueTotal)}</Link></dd>
            {due.length > 0 && <p className="text-sm text-ink/70">{due.length} {due.length === 1 ? "bill" : "bills"}</p>}
          </div>
        </dl>
      </section>

      <section className="card !p-0">
        <div className="flex items-baseline justify-between gap-4 px-5 pt-5 sm:px-6">
          <h2 className="heading">Stock balance</h2>
          <Link href="/staff/stock" className="link text-sm">Open stock ›</Link>
        </div>
        {!stock.length ? (
          <p className="soft px-5 pb-5 pt-2 text-sm sm:px-6">No products yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="mt-3 w-full min-w-[30rem] text-sm">
              <thead className="border-b border-line text-left text-xs uppercase tracking-wider text-[color:var(--text-secondary)]">
                <tr>
                  <th className="px-5 py-2.5 sm:px-6">Product</th>
                  <th className="px-3 py-2.5 text-right">In the store</th>
                  <th className="px-3 py-2.5 text-right">Sold, not supplied</th>
                  <th className="px-5 py-2.5 text-right sm:px-6">Free to sell</th>
                </tr>
              </thead>
              <tbody>
                {stock.map((p) => {
                  const inStore = Number(p.stock);
                  const sold = promised.get(String(p.name).toLowerCase()) ?? 0;
                  const free = inStore - sold;
                  const count = (n: number) => n.toLocaleString("en-NG", { maximumFractionDigits: 3 });
                  return (
                    <tr key={p.id} className="border-b border-line last:border-0">
                      <td className="px-5 py-2.5 font-medium sm:px-6">
                        <Link href={`/staff/stock?product=${p.id}`} className="hover:underline">{p.name}</Link>
                      </td>
                      {p.counted ? (
                        <>
                          <td className={`px-3 py-2.5 text-right font-semibold tabular-nums ${inStore < 0 ? "text-danger" : ""}`}>{count(inStore)} {p.unit}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{count(sold)}</td>
                          <td className={`px-5 py-2.5 text-right font-semibold tabular-nums sm:px-6 ${free < 0 ? "text-danger" : ""}`}>{count(free)}</td>
                        </>
                      ) : (
                        <td colSpan={3} className="soft px-5 py-2.5 text-right sm:px-6">Not counted yet</td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="heading">Orders by step</h2>
          <ul className="mt-4 space-y-2">
            {stages.map((s) => (
              <li key={s.status}>
                <Link href={`/staff/orders?status=${s.status}`} className="group grid grid-cols-[9.5rem_1fr_2rem] items-center gap-3 text-sm">
                  <span className="truncate group-hover:underline">{s.name}</span>
                  <span className="h-2.5 rounded-full bg-pale"><span className="block h-full rounded-full bg-accent" style={{ width: `${(s.n / most) * 100}%` }} /></span>
                  <span className="text-right font-semibold tabular-nums">{s.n}</span>
                </Link>
              </li>
            ))}
            {!stages.length && <li className="text-sm text-ink/60">No open orders.</li>}
          </ul>
        </section>

        <section className="card">
          <h2 className="heading">Needs attention</h2>
          <ul className="mt-4 space-y-2 text-sm">
            {late.slice(0, 6).map((o) => (
              <li key={o.id} className="flex items-start gap-2">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-danger" aria-hidden />
                <Link href={`/staff/orders/${o.id}`} className="hover:underline">{o.number} {o.customer_name}: {o.hours} hours at &ldquo;{STATUSES[o.status as Status]}&rdquo; (limit {o.limit})</Link>
              </li>
            ))}
            {late.length > 6 && <li className="text-ink/70">and {late.length - 6} more late orders</li>}
            {low.map((p) => (
              <li key={p.id} className="flex items-start gap-2">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-maize" aria-hidden />
                <Link href="/staff/stock" className="hover:underline">Low stock: {p.name}, {Number(p.stock)} {p.unit} left (line {Number(p.low_at)})</Link>
              </li>
            ))}
            {warnings.map((a) => (
              <li key={a} className="flex items-start gap-2">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden />
                <span>{a}</span>
              </li>
            ))}
            {!late.length && !low.length && !warnings.length && <li className="text-ink/60">Nothing needs attention.</li>}
          </ul>
        </section>
      </div>

      {targets.length > 0 && (
        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="heading">Sales against targets, this month</h2>
            <Link href="/staff/settings" className="chip">Set targets</Link>
          </div>
          <ol className="mt-4 space-y-3">
            {targets.map((t, i) => {
              const target = Number(t.month_target ?? 0);
              const pct = target ? Math.round((Number(t.month_kobo) / target) * 100) : null;
              return (
                <li key={t.id} className="grid grid-cols-[1.5rem_8rem_1fr_auto] items-center gap-3 text-sm">
                  <span className="font-semibold text-ink/60">{i + 1}</span>
                  <span className="truncate font-semibold">{t.name}</span>
                  <span className="h-2.5 rounded-full bg-pale">{pct !== null && <span className={`block h-full rounded-full ${pct >= 100 ? "bg-leaf" : "bg-accent"}`} style={{ width: `${Math.min(pct, 100)}%` }} />}</span>
                  <span className="tabular-nums">{naira(Number(t.month_kobo))}{pct !== null && <span className="text-ink/60"> of {naira(target)} ({pct}%)</span>}</span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section>
        <h2 className="heading">Shortcuts</h2>
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {JOBS.map(([label, href, icon]) => (
            <li key={href}>
              <Link href={href} className="card lift flex h-full items-center gap-3 !p-3.5 text-sm font-semibold leading-snug">
                <Icon name={icon} className="h-5 w-5 text-accent" />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** Every open order that is on someone else's desk. The director can open any of them and do the step. */
export function TeamWork({ orders, who, gate }: { orders: Row[]; who?: string; gate?: string }) {
  const roles = [...new Set(orders.map((o) => nextFor(o)!.role))] as Role[];
  const shown = who ? orders.filter((o) => nextFor(o)!.role === who) : orders;
  const link = (role?: string) => {
    const query = new URLSearchParams({ ...(gate && { gate }), ...(role && { who: role }) }).toString();
    return `/staff${query && `?${query}`}#team`;
  };
  return (
    <section id="team" className="scroll-mt-6">
      <h2 className="heading">With the team ({orders.length})</h2>
      <p className="soft mt-1">You can open any of these and do the step yourself.</p>
      {roles.length > 1 && (
        <nav className="mt-4 flex flex-wrap gap-2" aria-label="Whose step it is">
          <Link href={link()} aria-current={who ? undefined : "page"} className="chip">
            Everyone ({orders.length})
          </Link>
          {roles.map((role) => (
            <Link key={role} href={link(role)} aria-current={who === role ? "page" : undefined} className="chip">
              {ROLES[role]} ({orders.filter((o) => nextFor(o)!.role === role).length})
            </Link>
          ))}
        </nav>
      )}
      <OrderList orders={shown} team empty="No other open orders." />
    </section>
  );
}
