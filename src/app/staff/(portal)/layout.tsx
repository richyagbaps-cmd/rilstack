import Image from "next/image";
import Link from "next/link";
import { db } from "../../../lib/db.ts";
import { seesStock } from "../../../lib/stock.ts";
import { isOffline, offlineStatus } from "../../../lib/offline.ts";
import { reach } from "../../../lib/pivot.ts";
import { ROLES, STATUSES, has, rolesOf, when, type Status } from "../../../lib/rules.ts";
import { requireUser } from "../../../lib/session.ts";
import { isMine, listOrders } from "../../../lib/workflow.ts";
import { logout } from "../actions.ts";
import { quickAction } from "../more-actions.ts";
import { seesCustomers } from "../../../lib/customers.ts";
import { unreadCount } from "../../../lib/notify.ts";
import { Initials } from "../drawings.tsx";
import { StaffNav } from "../nav.tsx";
import { OfflineBar } from "../offline-bar.tsx";

import { aiReady } from "../../../lib/assistant.ts";
import { AskAi } from "../ask-ai.tsx";
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const database = await db();
  const unread = isOffline() ? 0 : await unreadCount(database.query, user.id);
  const queue = (await listOrders(await db(), user)).filter((o) => isMine(user, o));
  const waiting = queue.length;
  const director = has(user, "director");
  const offline = isOffline() ? await offlineStatus((await db()).query) : null;
  const links: [string, string, boolean][] = [
    ["/staff", director ? "Dashboard" : "Queue", true],
    ["/staff/finance/assistant", "Assistant", has(user, "accountant", "director")],
    ["/staff/orders/new", "New order", has(user, "field_marketer", "marketing_officer", "marketing_manager", "director")],
    ["/staff/orders", rolesOf(user).every((r) => r === "field_marketer" || r === "marketing_officer") ? "My orders" : "All orders", true],
    ["/staff/reports", "Reports", !!reach(user, "sales")],
    ["/staff/commission", "Commission", true],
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
      <header className="border-white/10 bg-black text-white lg:sticky lg:border-r lg:top-0 lg:flex lg:h-screen lg:flex-col lg:gap-7 lg:overflow-y-auto lg:px-3 lg:py-5 print:hidden">
        <Link href="/staff" className="hidden items-center gap-3 px-2 lg:flex">
          <Image src="/images/rick-investments-logo-white.png" alt="" width={44} height={46} className="h-11 w-auto shrink-0" />
          <span className="font-semibold leading-tight">Rick Investments</span>
        </Link>
        <StaffNav
          waiting={waiting}
          links={links.filter(([, , shown]) => shown).map(([href, label]) => [href, label])}
        />
        <div className="hidden lg:mt-auto lg:flex lg:flex-col lg:items-stretch lg:gap-4">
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
      <div className="min-w-0">
      <div className="site-header sticky top-0 z-20 print:hidden">
        <div className="mx-auto flex h-11 max-w-6xl items-center justify-between gap-4 px-4 sm:px-8">
          <Link href="/staff/account" className="flex min-w-0 items-center gap-2.5 text-sm">
            <Image src="/images/rick-investments-logo-white.png" alt="" width={27} height={28} className="h-7 w-auto lg:hidden" />
            <span className="truncate font-semibold">{user.name}</span>
            <span className="hidden rounded-full bg-pale px-2.5 py-0.5 text-[0.6875rem] font-semibold uppercase tracking-wider text-[color:var(--text-secondary)] sm:inline">
              {user.signs ? "Signing for director" : ROLES[user.role]}
            </span>
          </Link>
          <div className="flex items-center gap-1">
          <details className="relative">
            <summary aria-label={`${waiting} waiting on you, ${unread} unread alerts`} className="relative grid h-9 w-9 cursor-pointer list-none place-items-center rounded-full hover:bg-white/10 [&::-webkit-details-marker]:hidden">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9Z M10 19a2 2 0 0 0 4 0" />
              </svg>
              {waiting + unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 min-w-[1.15rem] rounded-full bg-accent px-1 text-center text-[0.6875rem] font-bold leading-[1.15rem] text-white">
                  {waiting + unread}
                </span>
              )}
            </summary>
            <div className="absolute right-0 top-full z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-[18px] border border-white/10 bg-surface p-2 text-sm">
              <p className="eyebrow px-3 pb-1 pt-2">Waiting on you</p>
              {queue.slice(0, 6).map((o) => (
                <Link key={o.id} href={`/staff/orders/${o.id}`} className="block rounded-xl px-3 py-2 hover:bg-pale">
                  <span className="block font-semibold">{o.number} · {o.customer_name}</span>
                  <span className="soft block text-xs">{STATUSES[o.status as Status]}</span>
                </Link>
              ))}
              {!queue.length && <p className="soft px-3 py-2">Nothing waiting on you.</p>}
              {queue.length > 6 && <Link href="/staff" className="link block px-3 py-2">See all {queue.length} ›</Link>}
              {!offline && (
                <Link href="/staff/alerts" className="mt-1 flex justify-between rounded-xl border-t border-white/10 px-3 py-2.5 hover:bg-pale">
                  <span>Alerts</span>
                  <span className="soft">{unread ? `${unread} unread` : "All read"} ›</span>
                </Link>
              )}
            </div>
          </details>
          <form action={logout} className="lg:hidden">
            <button className="rounded-full px-3 py-1.5 text-sm text-accent hover:bg-white/10">Log out</button>
          </form>
          </div>
        </div>
      </div>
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
          <form key={n.id} action={quickAction} className="mb-4 flex items-start justify-between gap-4 rounded-xl border border-accent/40 bg-accent/15 px-5 py-3 text-sm print:hidden">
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
      <AskAi ready={await aiReady()} offline={!!offline} books={has(user, "accountant", "director")} />
      </div>
    </div>
  );
}
