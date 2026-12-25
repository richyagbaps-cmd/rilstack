import Link from "next/link";
import { db } from "../../../../lib/db.ts";
import { ALERTS, myAlerts, type Alert } from "../../../../lib/notify.ts";
import { when } from "../../../../lib/rules.ts";
import { requireUser } from "../../../../lib/session.ts";
import { quickAction } from "../../more-actions.ts";
import { Top } from "../../pieces.tsx";
import { Empty } from "../../empty.tsx";
import { pushKey } from "../../../../lib/push.ts";
import { AlertsOnDevice } from "../../device-setup.tsx";

export default async function Alerts() {
  const user = await requireUser();
  const alerts = await myAlerts((await db()).query, user.id);
  const unread = alerts.some((a) => !a.read_at);
  return (
    <div className="max-w-3xl space-y-6">
      <Top title="Alerts">
        <Link href="/staff/account" className="chip">Choose alerts</Link>
        {unread && (
          <form action={quickAction}>
            <input type="hidden" name="what" value="read_alerts" />
            <button className="chip">Mark all read</button>
          </form>
        )}
      </Top>
      <section className="card">
        <h2 className="heading">This device</h2>
        <div className="mt-3">
          <AlertsOnDevice publicKey={pushKey()} />
        </div>
      </section>
      <ul className="card-list">
        {alerts.map((a) => (
          <li key={a.id} className="flex items-start gap-3 py-4">
            <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${a.read_at ? "bg-line" : a.kind === "security" || a.kind === "late" ? "bg-danger" : "bg-accent"}`} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className={a.read_at ? "text-ink/75" : "font-semibold"}>{a.link ? <Link href={a.link} className="hover:underline">{a.body}</Link> : a.body}</p>
              <p className="mt-0.5 text-sm text-ink/60">{ALERTS[a.kind as Alert] ?? a.kind} · {when(a.created_at)}</p>
            </div>
          </li>
        ))}
      </ul>
      {!alerts.length && <Empty>Nothing yet. Messages, late orders, low stock and approvals will show here.</Empty>}
    </div>
  );
}
