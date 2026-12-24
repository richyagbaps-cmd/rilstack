import type { Row } from "../../lib/db.ts";
import type { Report } from "../../lib/finance.ts";
import { METHODS } from "../../lib/ledger.ts";
import { ROLES, naira, type Role } from "../../lib/rules.ts";
import { field } from "./forms.tsx";

/** Downloads what is on the screen. `with` is what the screen was filtered by. */
export function PdfLink({ what, with: search = {}, label = "Download PDF", small }: { what: string; with?: Record<string, string | undefined>; label?: string; small?: boolean }) {
  const query = new URLSearchParams({ what });
  for (const [key, value] of Object.entries(search)) if (value) query.set(key, value);
  return (
    <a href={`/staff/pdf?${query}`} download className={small ? "text-sm underline print:hidden" : "chip print:hidden"}>
      {label}
    </a>
  );
}

/** A page's heading with its buttons beside it. */
export function Top({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="title">{title}</h1>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

const kind = (p: Row) => (p.referrer ? "outside the company" : ROLES[p.role as Role].toLowerCase());

/** Every sale belongs to someone: any member of staff, or a person outside the company who brought the customer. */
export function SellerSelect({ people, value = "", label = "Who brought this sale?", hint, locked }: { people: Row[]; value?: string | null; label?: string; hint?: string; locked?: boolean }) {
  const known = people.some((p) => p.id === value);
  if (locked) {
    const person = people.find((p) => p.id === value);
    return (
      <div className="text-sm">
        <p className="font-medium">{label}</p>
        <p className="mt-1">{person ? `${person.name} (${kind(person)})` : "The person who placed the order"}</p>
        <p className="mt-1 text-ink/75">Set when the order was placed. Only the director can change it.</p>
      </div>
    );
  }
  const staff = people.filter((p) => !p.referrer);
  const outside = people.filter((p) => p.referrer);
  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium">
        {label}
        <select className={field} name="attributed_to" defaultValue={known ? value! : ""} required>
          <option value="" disabled>
            Choose a person
          </option>
          <optgroup label="Staff">
            {staff.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({kind(p)})
              </option>
            ))}
          </optgroup>
          {outside.length > 0 && (
            <optgroup label="People outside the company">
              {outside.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}, {p.referrer_phone}
                </option>
              ))}
            </optgroup>
          )}
          <option value="outside">Someone new outside the company (fill in below)</option>
        </select>
        {hint && <span className="mt-1 block font-normal text-ink/75">{hint}</span>}
      </label>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Brought by someone new outside the company?</summary>
        <p className="mt-2 text-ink/75">Choose &quot;Someone new outside the company&quot; above, then give their name and phone. They earn the commission for other people, paid straight away.</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <label className="block font-medium">
            Their name
            <input name="referrer_name" className={field} maxLength={120} autoComplete="off" />
          </label>
          <label className="block font-medium">
            Their phone
            <input name="referrer_phone" className={field} inputMode="tel" maxLength={40} autoComplete="off" />
          </label>
        </div>
      </details>
    </div>
  );
}

/** Cash, cheque or transfer, for money we pay out. */
export function HowPaid({ empty }: { empty?: string }) {
  return (
    <>
      <label className="block text-sm font-medium">
        How it was paid
        <select className={field} name="method" defaultValue="">
          <option value="" disabled={!empty}>
            {empty ?? "Choose"}
          </option>
          {Object.entries(METHODS).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium">
        Cheque number or transfer reference
        <input className={field} name="reference" autoComplete="off" />
        <span className="mt-1 block font-normal text-ink/75">A cheque always needs its number.</span>
      </label>
    </>
  );
}

const show = (cell: string | number) => (typeof cell === "number" ? naira(cell) : cell);

/** Numbers are money in kobo. */
export function ReportTable({ report }: { report: Report }) {
  const side = (i: number) => (i ? "pl-3 text-right" : "pr-3 text-left");
  if (!report.rows.length) return <p className="text-ink/75">Nothing to show for these dates.</p>;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="border-b border-ink/40">
            {report.columns.map((c, i) => (
              <th key={i} className={`py-2 font-medium ${side(i)}`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {report.rows.map((row, r) => (
            <tr key={r} className={`border-b border-ink/10 ${/^(Total |Gross)/.test(String(row[0])) ? "font-semibold" : ""}`}>
              {row.map((cell, i) => (
                <td key={i} className={`py-2 ${side(i)}`}>
                  {show(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {report.totals && (
          <tfoot>
            <tr className="font-bold">
              {report.totals.map((cell, i) => (
                <td key={i} className={`py-2 ${side(i)}`}>
                  {show(cell)}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
