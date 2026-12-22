import Image from "next/image";
import Link from "next/link";
import { db } from "../../../lib/db.ts";
import { seesStock } from "../../../lib/stock.ts";
import { isOffline, offlineStatus } from "../../../lib/offline.ts";
import { isSeller } from "../../../lib/people.ts";
import { reach } from "../../../lib/pivot.ts";
import { ROLES, has, rolesOf, when } from "../../../lib/rules.ts";
import { requireUser } from "../../../lib/session.ts";
import { isMine, listOrders } from "../../../lib/workflow.ts";
import { logout } from "../actions.ts";
import { quickAction } from "../more-actions.ts";
import { seesCustomers } from "../../../lib/customers.ts";
import { unreadCount } from "../../../lib/notify.ts";
import { Initials } from "../drawings.tsx";
import { StaffNav } from "../nav.tsx";
import { OfflineBar } from "../offline-bar.tsx";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const database = await db();
  const unread = isOffline() ? 0 : await unreadCount(database.query, user.id);
  const waiting = (await listOrders(await db(), user)).filter((o) => isMine(user, o)).length;
  const director = has(user, "director");
  const offline = isOffline() ? await offlineStatus((await db()).query) : null;
  const links: [string, string, boolean][] = [
    ["/staff", director ? "Dashboard" : "Queue", true],
    ["/staff/orders/new", "New order", has(user, "field_marketer", "marketing_officer", "marketing_manager", "director")],
    ["/staff/orders", rolesOf(user).every((r) => r === "field_marketer" || r === "marketing_officer") ? "My orders" : "All orders", true],
    ["/staff/reports", "Reports", !!reach(user, "sales")],
    ["/staff/commission", "Commission", isSeller(user) || has(user, "accountant", "director")],
    ["/staff/finance", "Finance", has(user, "accountant", "director")],
    ["/staff/customers", "Customers", seesCustomers(user)],
    ["/staff/stock", "Stock", seesStock(user)],
    ["/staff/products", "Products", true],
    ["/staff/team", "Staff", director && !offline],
    ["/staff/audit", "Audit log", director],
    ["/staff/site", "Website", director && !offline],
    ["/staff/settings", "Settings", director && !offline],
    ["/staff/alerts", unread ? `Alerts (${unread})` : "Alerts", !offline],
  ];
  const notices = offline ? [] : await database.query(
    `select a.id, a.body from ops.announcements a where a.ends_at > now()
     and not exists (select 1 from ops.dismissals d where d.announcement_id = a.id and d.user_id = $1) order by a.created_at desc`,
    [user.id],
  );
  const covering = offline ? [] : await database.query(
    `select u.name, u.away_until::text as until from ops.users u where u.away_alternate = $1 and current_date between u.away_from and u.away_until`,
    [user.id],
  );
  return (
    <div className="min-h-screen bg-canvas lg:grid lg:grid-cols-[15.5rem_1fr] print:block print:bg-white">
      <header className="glow bg-deep text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:gap-7 lg:overflow-y-auto lg:px-3 lg:py-5 print:hidden">
        <Link href="/staff" className="hidden items-center gap-3 px-2 lg:flex">
          <span className="shrink-0 overflow-hidden rounded-full bg-surface p-1">
            <Image src="/icons/rick-investments-badge.png" alt="" width={34} height={34} />
          </span>
          <span className="font-semibold leading-tight">Rick Investments</span>
        </Link>
        <StaffNav
          waiting={waiting}
          links={links.filter(([, , shown]) => shown).map(([href, label]) => [href, label])}
        />
        <div className="flex items-center justify-between gap-4 px-4 py-3 lg:mt-auto lg:flex-col lg:items-stretch lg:p-0">
          <Link href="/staff/account" className="flex min-w-0 items-center gap-3 rounded-xl lg:p-2 lg:hover:bg-white/10">
            <Initials name={user.name} className="h-9 w-9 text-sm" />
            <span className="min-w-0 text-sm leading-snug">
              <span className="block font-semibold">{user.name}</span>
              {rolesOf(user).map((r) => ROLES[r]).join(", ")}
              {user.signs && " (signing for the director)"}
            </span>
          </Link>
          <form action={logout} className="shrink-0">
            <button className="btn w-full border border-white/25 !py-2 !text-sm hover:bg-white/10">Log out</button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full min-w-0 max-w-6xl px-4 pb-32 pt-6 sm:px-8 lg:py-10 print:p-0">
        {offline && (
          <OfflineBar
            waiting={offline.waiting}
            copied={offline.copied ? when(offline.copied) : "never"}
            failed={offline.failed.map(({ id, what, reason }) => ({ id, what, reason }))}
            canSend={has(user, "accountant", "director")}
          />
        )}
        {notices.map((n) => (
          <form key={n.id} action={quickAction} className="mb-4 flex items-start justify-between gap-4 rounded-xl border border-accent/40 bg-brand/15 px-5 py-3 text-sm print:hidden">
            <input type="hidden" name="what" value="dismiss_notice" />
            <input type="hidden" name="notice_id" value={n.id} />
            <p><span className="mr-2 font-semibold text-accent">Notice</span>{n.body}</p>
            <button className="shrink-0 font-semibold underline">Dismiss</button>
          </form>
        ))}
        {covering.map((c) => (
          <p key={c.name} className="mb-4 rounded-xl border border-maize/40 bg-note px-5 py-3 text-sm print:hidden">
            You are covering for {c.name}, who is away until {c.until}. Their work can be done by you from the orders list.
          </p>
        ))}
        {children}
      </main>
    </div>
  );
}
