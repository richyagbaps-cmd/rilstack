import Link from "next/link";
import { address, money, type Pivot, type Table } from "../../lib/pivot.ts";

/** Every number opens the list of orders or payments that make it up. */
export function PivotTable({ p, t, heat, most = 500, links = true }: { p: Pivot; t: Table; heat?: boolean; most?: number; /** Off when the totals are of only some people. */ links?: boolean }) {
  if (!t.rows.length) return <p className="card text-ink/75">Nothing in these dates.</p>;
  const last = p.cols ? p.show.length : 0;
  const link = (value: string | number, filters: Record<string, string>) => (
    <Link className="hover:underline" href={`/staff/reports/details?${address(p, filters)}`}>
      {money(value)}
    </Link>
  );
  return (
    <div className="card overflow-x-auto !p-0">
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="border-b border-ink/40">
            {t.columns.map((c, i) => (
              <th key={i} scope="col" className={`px-3 py-3 font-medium ${i < t.labels ? "text-left" : "text-right"} ${i ? "" : "sticky left-0 bg-surface pl-5"}`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.rows.slice(0, most).map((row, r) => (
            <tr key={r} className="border-b border-ink/10">
              {row.map((cell, i) => {
                const depth = heat && i >= t.labels && i < row.length - last && typeof cell.value === "number" && t.max ? Math.max(cell.value, 0) / t.max : 0;
                return (
                  <td
                    key={i}
                    className={`px-3 py-2.5 ${i < t.labels ? "" : "whitespace-nowrap text-right"} ${i ? "" : "sticky left-0 min-w-32 bg-surface pl-5 font-medium"} ${last && i >= row.length - last ? "font-bold" : ""}`}
                    style={depth ? { backgroundColor: `rgba(122, 43, 214, ${(0.05 + depth * 0.33).toFixed(3)})` } : undefined}
                  >
                    {cell.filters ? link(cell.value, cell.filters) : money(cell.value)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-bold">
            {t.totals.map((cell, i) => (
              <td key={i} className={`px-3 py-3 ${i < t.labels ? "" : "whitespace-nowrap text-right"} ${i ? "" : "sticky left-0 bg-surface pl-5"}`}>
                {cell.filters && links ? link(cell.value, cell.filters) : money(cell.value)}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      {t.rows.length > most && (
        <p className="px-5 py-3 text-sm text-ink/75">The first {most} of {t.rows.length}. The downloads have them all.</p>
      )}
    </div>
  );
}
