import Image from "next/image";
import Link from "next/link";
import { db } from "../../../lib/db.ts";
import { isOffline, offlineStatus } from "../../../lib/offline.ts";
import { isSeller } from "../../../lib/people.ts";
import { reach } from "../../../lib/pivot.ts";
import { ROLES, has, rolesOf, when } from "../../../lib/rules.ts";
import { requireUser } from "../../../lib/session.ts";
import { isMine, listOrders } from "../../../lib/workflow.ts";
import { Avatar } from "../../stickers.tsx";
import { logout } from "../actions.ts";
import { StaffNav } from "../nav.tsx";
import { OfflineBar } from "../offline-bar.tsx";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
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
    ["/staff/products", "Products", true],
    ["/staff/team", "Staff", director && !offline],
    ["/staff/audit", "Audit log", director],
    ["/staff/site", "Website", director && !offline],
  ];
  return (
    <div className="min-h-screen bg-[#e3f3fd] lg:grid lg:grid-cols-[16.5rem_1fr] print:block print:bg-white">
      <header className="bg-ink text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:gap-8 lg:overflow-y-auto lg:p-5 print:hidden">
        <Link href="/staff" className="hidden items-center gap-3 lg:flex">
          <span className="shrink-0 overflow-hidden rounded-full bg-white p-1">
            <Image src="/icons/rick-investments-badge.png" alt="" width={44} height={44} />
          </span>
          <span className="font-fat leading-tight">Rick Investments</span>
        </Link>
        <StaffNav
          waiting={waiting}
          links={links.filter(([, , shown]) => shown).map(([href, label]) => [href, label])}
        />
        <div className="flex items-center justify-between gap-4 px-4 py-3 lg:mt-auto lg:flex-col lg:items-stretch lg:p-0">
          <Link href="/staff/account" className="flex min-w-0 items-center gap-3 rounded-3xl lg:p-2 lg:hover:bg-white/15">
            <Avatar name={user.name} className="h-11 w-11" />
            <span className="min-w-0 text-sm leading-snug">
              <span className="block font-bold">{user.name}</span>
              {rolesOf(user).map((r) => ROLES[r]).join(", ")}
              {user.signs && " (signing for the director)"}
            </span>
          </Link>
          <form action={logout} className="shrink-0">
            <button className="btn w-full bg-white/15 !px-4 !py-2 text-sm hover:bg-white/25">Log out</button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-32 pt-6 sm:px-8 lg:py-10 print:p-0">
        {offline && (
          <OfflineBar
            waiting={offline.waiting}
            copied={offline.copied ? when(offline.copied) : "never"}
            failed={offline.failed.map(({ id, what, reason }) => ({ id, what, reason }))}
            canSend={has(user, "accountant", "director")}
          />
        )}
        {children}
      </main>
    </div>
  );
}
