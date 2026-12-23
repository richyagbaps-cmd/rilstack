import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "../../../../lib/db.ts";
import { AUDIT_KINDS, auditRows } from "../../../../lib/papers.ts";
import { sellers } from "../../../../lib/people.ts";
import { ROLES, has, when, type Role } from "../../../../lib/rules.ts";
import { requireUser } from "../../../../lib/session.ts";
import { field } from "../../forms.tsx";
import { PdfLink, Top } from "../../pieces.tsx";
import { Empty } from "../../empty.tsx";

export default async function Audit({ searchParams }: { searchParams: Promise<{ kind?: string; before?: string; person?: string }> }) {
  if (!has(await requireUser(), "director")) redirect("/staff");
  const { kind = "", before, person = "" } = await searchParams;
  const { query } = await db();
  const rows = await auditRows(query, { kind, before, person });
  const people = await sellers(query, true);
  const link = (change: Record<string, string>) => {
    const search = new URLSearchParams(Object.entries({ kind, person, ...change }).filter(([, v]) => v));
    return `/staff/audit${search.size ? `?${search}` : ""}`;
  };
  return (
    <div className="space-y-6">
      <Top title="Audit log">
        <PdfLink what="audit" with={{ kind, person, before }} />
      </Top>
      <p className="text-ink/75">Every step, change and login. Nothing here can be edited or removed in the app.</p>
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Type of record">
        {Object.entries(AUDIT_KINDS).map(([value, label]) => (
          <Link key={value} href={link({ kind: value })} aria-current={kind === value ? "page" : undefined} className="chip">
            {label}
          </Link>
        ))}
      </nav>
      <form className="flex flex-wrap items-end gap-3">
        {kind && <input type="hidden" name="kind" value={kind} />}
        <label className="min-w-60 text-sm font-medium">
          Only sales brought by
          <select className={field} name="person" defaultValue={person}>
            <option value="">Anyone</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button className="btn bg-brand text-onbrand">Show</button>
      </form>
      <ol className="card-list text-sm">
        {rows.map((r) => (
          <li key={r.id} className="py-2">
            <p className="break-words">
              {r.order_id && (
                <Link className="mr-2 underline" href={`/staff/orders/${r.order_id}`}>
                  {r.number}
                </Link>
              )}
              {r.event}
            </p>
            <p className="text-ink/75">
              {!r.name ? "Nobody logged in" : r.name.startsWith("system:") ? "The import of old records" : `${r.name} (${ROLES[r.role as Role].toLowerCase()})`}, {when(r.created_at)}
              {r.ip && `, from ${r.ip}`}
              {r.agent && <span className="block text-xs text-ink/55">{r.agent.slice(0, 120)}</span>}
            </p>
          </li>
        ))}
      </ol>
      {!rows.length && <Empty>Nothing recorded here.</Empty>}
      {rows.length === 100 && (
        <Link className="underline" href={link({ before: new Date(rows.at(-1)!.created_at).toISOString() })}>
          Older
        </Link>
      )}
    </div>
  );
}
