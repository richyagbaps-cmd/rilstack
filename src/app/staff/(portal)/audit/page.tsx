import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "../../../../lib/db.ts";
import { ROLES, has, when, type Role } from "../../../../lib/rules.ts";
import { requireUser } from "../../../../lib/session.ts";

const KINDS = { "": "Everything", order: "Orders", change: "Books, products and website", security: "Logins and accounts", read: "Records opened" };

export default async function Audit({ searchParams }: { searchParams: Promise<{ kind?: string; before?: string }> }) {
  if (!has(await requireUser(), "director")) redirect("/staff");
  const { kind = "", before } = await searchParams;
  const start = before && !Number.isNaN(Date.parse(before)) ? new Date(before).toISOString() : null;
  const rows = await (await db()).query(
    `select * from (
       select 'e' || e.id as id, 'order' as kind, e.actor_name as name, e.actor_role as role,
              replace(e.action, '_', ' ') || coalesce(', version ' || e.doc_version, '')
                || case when e.note <> '' then ': ' || e.note else '' end as event,
              e.ip, e.created_at, o.id as order_id, o.number
       from ops.events e join ops.orders o on o.id = e.order_id
       union all
       select 's' || l.id, l.kind, u.name, u.role, l.event, l.ip, l.created_at, null, null
       from ops.security_log l left join ops.users u on u.id = l.user_id) x
     where ($1 = '' or kind = $1) and ($2::timestamptz is null or created_at < $2::timestamptz)
     order by created_at desc, id desc limit 100`,
    [kind, start],
  );
  const last = rows.at(-1);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Audit log</h1>
      <p className="text-slate-600">Every step, change and login. Nothing here can be edited or removed in the app.</p>
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Type of record">
        {Object.entries(KINDS).map(([value, label]) => (
          <Link
            key={value}
            href={value ? `/staff/audit?kind=${value}` : "/staff/audit"}
            aria-current={kind === value ? "page" : undefined}
            className={`rounded-full border px-3 py-1 ${kind === value ? "border-[#1b3f5f] bg-[#1b3f5f] text-white" : "border-slate-400"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <ol className="divide-y divide-slate-200 border-y border-slate-200 text-sm">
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
            <p className="text-slate-600">
              {r.name ? `${r.name} (${ROLES[r.role as Role].toLowerCase()})` : "Nobody logged in"}, {when(r.created_at)}
              {r.ip && `, from ${r.ip}`}
            </p>
          </li>
        ))}
      </ol>
      {!rows.length && <p className="text-slate-600">Nothing recorded yet.</p>}
      {rows.length === 100 && (
        <Link className="underline" href={`/staff/audit?kind=${kind}&before=${encodeURIComponent(new Date(last!.created_at).toISOString())}`}>
          Older
        </Link>
      )}
    </div>
  );
}
