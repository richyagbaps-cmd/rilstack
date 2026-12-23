import type { Metadata } from "next";
import Link from "next/link";
import { targetProgress } from "../../../../lib/kpi.ts";
import { redirect } from "next/navigation";
import { db } from "../../../../lib/db.ts";
import {
  DIMENSIONS, KIND_NAMES, MEASURES, PERIODS, PRESETS, address, describe, facts, label, period, pipeline, pivot, presetPivot, reach, readPivot,
  type Fact, type Kind, type Pivot,
} from "../../../../lib/pivot.ts";
import { STATUSES, has, naira, type Status } from "../../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../../lib/session.ts";
import { bookAction } from "../../actions.ts";
import { Columns } from "../../columns.tsx";
import { ActionForm, field } from "../../forms.tsx";
import { Text } from "../../order-forms.tsx";
import { PdfLink, Top } from "../../pieces.tsx";
import { PivotTable } from "../../pivot-table.tsx";

export const metadata: Metadata = { title: "Reports" };

const FILTERS: Record<string, string[]> = {
  sales: ["seller", "submitter", "product", "customer", "source", "method"], commission: ["seller", "product", "customer"], products: ["product", "category", "seller", "customer"], payments: ["payee", "category", "method", "account"],
};
type Search = Record<string, string | undefined>;

/** The boxes of "Build your own" come in one by one; the address keeps them as lists. */
function tidy(search: Search): Search {
  const pick = (start: string) => Object.entries(search).filter(([k, v]) => k.startsWith(start) && v);
  const rows = pick("row_").sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => v).join(",");
  const show = pick("show_").map(([k]) => k.slice(5)).join(",");
  return { ...search, ...(rows && { rows }), ...(show && { show }) };
}

const Select = ({ name, label: text, value, options, empty }: { name: string; label: string; value: string; options: [string, string][]; empty?: string }) => (
  <label className="min-w-0 text-sm font-medium">
    {text}
    <select className={field} name={name} defaultValue={value}>
      {empty !== undefined && <option value="">{empty}</option>}
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  </label>
);

/** Dates and filters, the same on every tab. */
function Filters({ tab, chosen, dims, all, children }: { tab: string; chosen: Pivot; dims: string[]; all: Fact[]; children?: React.ReactNode }) {
  const now = (name: string) => period(name)[0] === chosen.from && period(name)[1] === chosen.to;
  const link = (from: string, to: string) => `/staff/reports?tab=${tab}&${address({ ...chosen, from, to })}`;
  return (
    <div className="card space-y-5 print:hidden">
      <nav className="flex flex-wrap gap-2" aria-label="Dates">
        {Object.entries(PERIODS).map(([name, text]) => (
          <Link key={name} href={link(...period(name))} aria-current={now(name) ? "page" : undefined} className="chip !bg-pale aria-[current]:!bg-brand">
            {text}
          </Link>
        ))}
      </nav>
      <form key={address(chosen)} className="space-y-4">
        <input type="hidden" name="tab" value={tab} />
        <input type="hidden" name="kind" value={chosen.kind} />
        {children}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          <label className="text-sm font-medium">
            From
            <input className={field} type="date" name="from" defaultValue={chosen.from} />
          </label>
          <label className="text-sm font-medium">
            To
            <input className={field} type="date" name="to" defaultValue={chosen.to} />
          </label>
          {dims.map((dim) => {
            const values = [...new Set([...all.map((f) => f.is[dim]), chosen.filters[dim]].filter(Boolean))].sort();
            return <Select key={dim} name={`f_${dim}`} label={DIMENSIONS[chosen.kind][dim]} value={chosen.filters[dim] ?? ""} empty="All" options={values.map((v) => [v, label(dim, v)])} />;
          })}
        </div>
        <div className="flex flex-wrap items-center gap-5">
          {chosen.kind === "sales" && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="ordered" value="1" defaultChecked={chosen.ordered} /> Use the day of the order, not the day the invoice was signed
            </label>
          )}
          <button className="btn bg-brand text-onbrand">Show</button>
          {Object.keys(chosen.filters).length > 0 && (
            <Link className="text-sm underline" href={`/staff/reports?tab=${tab}&${address({ ...chosen, filters: {} })}`}>
              Clear the filters
            </Link>
          )}
        </div>
      </form>
    </div>
  );
}

export default async function Reports({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sales = reach(user, "sales");
  if (!sales) redirect("/staff");
  const search = tidy(Object.fromEntries(Object.entries(await searchParams).filter(([, v]) => typeof v === "string")));
  const { query } = await db();
  const tabs: [string, string][] = [
    ["sales", "Sales"], ["products", "Products"], ["commission", "Commission"], ...(reach(user, "payments") ? ([["payments", "Payments"]] as [string, string][]) : []), ["build", "Build your own"], ["saved", "Saved"],
  ];
  const tab = tabs.some(([t]) => t === search.tab) ? search.tab! : "sales";
  await noteRead(user, `Opened the reports: ${tabs.find(([t]) => t === tab)![1]}`);
  const kinds = (Object.keys(DIMENSIONS) as Kind[]).filter((k) => reach(user, k));
  const heading = (
    <>
      <Top title={sales === "own" ? "Your sales" : "Reports"} />
      <nav className="flex gap-5 overflow-x-auto border-b border-line [scrollbar-width:thin] print:hidden" aria-label="Reports">
        {tabs.map(([t, name]) => (
          <Link key={t} href={`/staff/reports?tab=${t}`} aria-current={t === tab ? "page" : undefined} className="tab">
            {name}
          </Link>
        ))}
      </nav>
    </>
  );

  if (tab === "saved") {
    const saved = await query(
      `select r.*, u.name as by from ops.saved_reports r join ops.users u on u.id = r.owner where r.owner = $1 or r.shared order by lower(r.name)`, [user.id],
    );
    const mayOpen = saved.filter((r) => reach(user, readPivot(Object.fromEntries(new URLSearchParams(r.address))).kind));
    return (
      <div className="space-y-6">
        {heading}
        {!mayOpen.length && (
          <p className="card">
            Nothing saved yet. Make a report under <Link className="underline" href="/staff/reports?tab=build">Build your own</Link>, give it a name and it stays here.
          </p>
        )}
        <ul className="card-list">
          {mayOpen.map((r) => {
            const p = readPivot(Object.fromEntries(new URLSearchParams(r.address)));
            return (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                <div>
                  <Link className="font-bold underline" href={`/staff/reports?tab=build&${r.address}`}>{r.name}</Link>
                  <p className="text-sm text-ink/75">{KIND_NAMES[p.kind]}, {describe(p)}. Saved by {r.by}{r.shared && ", for everyone"}.</p>
                </div>
                <div className="flex items-center gap-4">
                  <PdfLink what="pivot" with={{ ...Object.fromEntries(new URLSearchParams(r.address)), name: r.name }} small />
                  {r.owner === user.id && (
                    <details>
                      <summary className="more">Delete</summary>
                      <div className="mt-3">
                        <ActionForm action={bookAction} hidden={{ action: "delete_report", report_id: r.id }} submit="Delete this report" tone="danger" />
                      </div>
                    </details>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  if (tab === "build") {
    const read = readPivot(search);
    const p = reach(user, read.kind) ? read : readPivot({}, { kind: "sales" });
    const { all, kept } = await facts(query, user, p);
    const t = pivot(p, kept);
    const dims = Object.entries(DIMENSIONS[p.kind]);
    return (
      <div className="space-y-6">
        {heading}
        {kinds.length > 1 && (
          <nav className="flex flex-wrap gap-2 print:hidden" aria-label="What to count">
            {kinds.map((k) => (
              <Link key={k} href={`/staff/reports?tab=build&kind=${k}&from=${p.from}&to=${p.to}`} aria-current={k === p.kind ? "page" : undefined} className="chip">
                {KIND_NAMES[k]}
              </Link>
            ))}
          </nav>
        )}
        <Filters tab="build" chosen={p} dims={FILTERS[p.kind === "cash" ? "payments" : p.kind].filter((d) => d in DIMENSIONS[p.kind])} all={all}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2].map((i) => (
              <Select key={i} name={`row_${i}`} label={i ? "Then by" : "A line for each"} value={p.rows[i] ?? ""} empty={i ? "Nothing more" : undefined} options={dims} />
            ))}
            <Select name="cols" label="A column for each" value={p.cols} empty="No columns" options={dims} />
          </div>
          <fieldset className="text-sm">
            <legend className="font-medium">Show</legend>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {Object.entries(MEASURES[p.kind]).map(([key, m]) => (
                <label key={key} className="flex items-center gap-2">
                  <input type="checkbox" name={`show_${key}`} defaultChecked={p.show.includes(key)} /> {m.name}
                </label>
              ))}
            </div>
          </fieldset>
        </Filters>
        <p className="text-sm text-ink/75">{KIND_NAMES[p.kind]}, {describe(p)}. Press any number to see what is behind it.</p>
        <PivotTable p={p} t={t} heat={!!p.cols} />
        <div className="flex flex-wrap gap-3">
          <PdfLink what="pivot" with={Object.fromEntries(new URLSearchParams(address(p)))} />
          <a className="chip" href={`/staff/reports/export?${address(p)}`}>Download for Excel</a>
        </div>
        <details className="card max-w-xl">
          <summary className="row">Save this report</summary>
          <div className="mt-4">
            <ActionForm key={address(p)} action={bookAction} hidden={{ action: "save_report", address: address(p) }} submit="Save">
              <Text label="Name" name="name" />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="shared" /> Let the others open it too. Each person still sees only what they may see.
              </label>
            </ActionForm>
          </div>
        </details>
      </div>
    );
  }

  const chosen = readPivot(search, { kind: tab === "payments" || tab === "commission" ? tab : "sales" });
  // Most reports on a tab read the same facts, so they are fetched once for each set of dates.
  const fetched = new Map<string, ReturnType<typeof facts>>();
  const get = (p: Pivot) => {
    const key = [p.kind, p.from, p.to, p.ordered, JSON.stringify(p.filters)].join("|");
    if (!fetched.has(key)) fetched.set(key, facts(query, user, p));
    return fetched.get(key)!;
  };
  const { all, kept } = await get(chosen);
  const of = (measure: string) => MEASURES[chosen.kind][measure].of(kept, kept);
  const sold = new Set(kept.map((f) => f.is.seller)).size;
  const tiles: [string, string][] =
    tab === "payments"
      ? [["Paid out", naira(of("amount"))], ["Payments", of("count").toLocaleString("en-NG")], ["Average payment", naira(of("average"))], ["People paid", String(new Set(kept.map((f) => f.is.payee)).size)]]
      : tab === "commission"
        ? [["Commission", naira(of("amount"))], ["Sales", of("count").toLocaleString("en-NG")], ["People", String(sold)], ["Products", String(new Set(kept.map((f) => f.is.product)).size)]]
        : [["Sales", naira(of("amount"))], ["Orders", of("count").toLocaleString("en-NG")], ["Average order", naira(of("average"))], sales === "all" ? ["People who sold", String(sold)] : ["Products", String(new Set(kept.map((f) => f.is.product)).size)]];
  const waiting = tab === "sales" ? await pipeline(query, user) : [];
  const everyone = reach(user, "sales") === "all";
  const progress = tab === "sales" ? (await targetProgress(query)).filter((t) => everyone || t.id === user.id) : [];
  const presets = await Promise.all(
    PRESETS[tab].map(async (preset, i) => {
      // A marketer's own page needs no list of sellers.
      if (reach(user, preset.pivot.kind) === "own" && (preset.only || preset.pivot.rows?.[0] === "seller" || preset.pivot.cols === "seller")) return null;
      const p = presetPivot(preset, chosen);
      const { kept: some } = await get(p);
      const t = pivot(p, preset.only ? some.filter(preset.only) : some);
      return { preset, i, p, t };
    }),
  );
  return (
    <div className="space-y-8">
      {heading}
      <Filters tab={tab} chosen={chosen} dims={FILTERS[tab].filter((d) => reach(user, chosen.kind) === "all" || d !== "seller")} all={all} />
      <section>
        <p className="text-sm text-ink/75">{describe(chosen)}. {tab === "payments" ? "Straight from the books." : chosen.ordered ? "" : "A sale counts on the day its invoice was signed."} Press any number to see what is behind it.</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {tiles.map(([name, value], i) => (
            <div key={name} className="stat">
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {presets.map((found) => {
        if (!found) return null;
        const { preset, i, p, t } = found;
        const search = { preset: `${tab}.${i}`, ...Object.fromEntries(new URLSearchParams(address({ ...chosen, ...(preset.pivot.kind !== chosen.kind && { kind: preset.pivot.kind }) }))) };
        return (
          <section key={preset.name}>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="heading">{preset.name}</h2>
                {preset.about && <p className="soft text-sm">{preset.about}</p>}
              </div>
              <div className="flex flex-wrap gap-4 text-sm">
                <PdfLink what="pivot" with={search} label="PDF" small />
                <a className="underline" href={`/staff/reports/export?${new URLSearchParams(search)}`}>Excel</a>
                {!preset.only && <Link className="underline" href={`/staff/reports?tab=build&${address(p)}`}>Change it</Link>}
              </div>
            </div>
            <div className="space-y-4">
              {preset.chart && t.rows.length > 0 && (
                <Columns
                  title={tab === "payments" ? "Paid out each month" : tab === "commission" ? "Commission earned each month" : "Sales each month"}
                  points={t.rows.map((r) => ({ name: String(r[0].value), value: Number(r[1].value), more: `${r[2].value} ${tab === "payments" ? "payments" : tab === "commission" ? "sales" : "orders"}` }))}
                />
              )}
              <PivotTable p={p} t={t} heat={preset.heat} most={25} links={!preset.only} />
            </div>
          </section>
        );
      })}
      {waiting.length > 0 && (
        <section>
          <h2 className="heading">On the way ({waiting.length})</h2>
          <p className="soft mt-1 text-sm">
            Approved orders worth {naira(waiting.reduce((s, o) => s + Number(o.amount), 0))} whose invoice is not in the books yet. They are not in the sales above.
          </p>
          <ul className="card-list mt-3 text-sm">
            {waiting.slice(0, 50).map((o) => (
              <li key={o.order_id} className="flex flex-wrap justify-between gap-4 py-2.5">
                <span><Link className="font-medium underline" href={`/staff/orders/${o.order_id}`}>{o.order_number}</Link>, {o.customer}, {STATUSES[o.status as Status].toLowerCase()}{has(user, "director", "accountant", "marketing_manager") && o.seller && `, sold by ${o.seller}`}</span>
                <span className="font-bold tabular-nums">{naira(Number(o.amount))}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {progress.length > 0 && (
        <section className="card">
          <h2 className="heading">{everyone ? "Sales against targets" : "Your sales against your target"}</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead><tr className="border-b border-line text-left"><th className="py-2">#</th><th className="py-2">Person</th><th className="py-2 text-right">This month</th><th className="py-2 text-right">Target</th><th className="py-2 text-right">This quarter</th><th className="py-2 text-right">Target</th></tr></thead>
              <tbody className="divide-y divide-line">
                {progress.map((t, i) => {
                  const pct = (a: number, b: number) => (b ? ` (${Math.round((a / b) * 100)}%)` : "");
                  return (
                    <tr key={t.id}>
                      <td className="py-2 text-ink/60">{i + 1}</td>
                      <td className="py-2 font-semibold">{t.name}</td>
                      <td className="py-2 text-right tabular-nums">{naira(Number(t.month_kobo))}<span className="text-ink/60">{pct(Number(t.month_kobo), Number(t.month_target ?? 0))}</span></td>
                      <td className="py-2 text-right tabular-nums">{t.month_target ? naira(Number(t.month_target)) : "–"}</td>
                      <td className="py-2 text-right tabular-nums">{naira(Number(t.quarter_kobo))}<span className="text-ink/60">{pct(Number(t.quarter_kobo), Number(t.quarter_target ?? 0))}</span></td>
                      <td className="py-2 text-right tabular-nums">{t.quarter_target ? naira(Number(t.quarter_target)) : "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
