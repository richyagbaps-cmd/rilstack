import Link from "next/link";
import { db } from "../../../lib/db.ts";
import { ROLES, has, rolesOf } from "../../../lib/rules.ts";
import { requireUser } from "../../../lib/session.ts";
import { isMine, listOrders } from "../../../lib/workflow.ts";
import { logout } from "../actions.ts";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const waiting = (await listOrders(await db(), user)).filter((o) => isMine(user, o)).length;
  const director = has(user, "director");
  const links: [string, string, boolean][] = [
    ["/staff", director ? "Approvals" : "Queue", true],
    ["/staff/orders/new", "New order", has(user, "field_marketer", "marketing_officer", "marketing_manager", "director")],
    ["/staff/orders", rolesOf(user).every((r) => r === "field_marketer" || r === "marketing_officer") ? "My orders" : "All orders", true],
    ["/staff/finance", "Finance", has(user, "accountant", "director")],
    ["/staff/products", "Products", true],
    ["/staff/team", "Staff", director],
    ["/staff/audit", "Audit log", director],
    ["/staff/site", "Website", director],
  ];
  return (
    <>
      <header className="border-b border-slate-300 print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
          <nav className="flex flex-wrap gap-x-5 gap-y-2 font-medium" aria-label="Staff">
            {links
              .filter(([, , shown]) => shown)
              .map(([href, label]) => (
                <Link key={href} href={href} className="hover:underline">
                  {label}
                  {href === "/staff" && waiting > 0 && (
                    <span className="ml-1.5 rounded-full bg-red-700 px-2 py-0.5 text-xs font-semibold text-white">
                      {waiting}
                      <span className="sr-only"> waiting on you</span>
                    </span>
                  )}
                </Link>
              ))}
          </nav>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <Link href="/staff/account" className="hover:underline">
              {user.name}, {rolesOf(user).map((r) => ROLES[r]).join(", ")}
              {user.signs && " (signing for the director)"}
            </Link>
            <form action={logout}>
              <button className="underline">Log out</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-8">{children}</main>
    </>
  );
}
