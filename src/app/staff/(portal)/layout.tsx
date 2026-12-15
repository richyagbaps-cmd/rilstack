import Link from "next/link";
import { ROLES } from "../../../lib/rules.ts";
import { requireUser } from "../../../lib/session.ts";
import { logout } from "../actions.ts";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const submits = user.role === "field_marketer" || user.role === "marketing_officer";
  return (
    <>
      <header className="border-b border-slate-300 print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
          <nav className="flex flex-wrap gap-x-5 gap-y-2 font-medium" aria-label="Staff">
            <Link href="/staff" className="hover:underline">
              Orders
            </Link>
            {submits && (
              <Link href="/staff/orders/new" className="hover:underline">
                New order
              </Link>
            )}
            {user.role === "director" && (
              <Link href="/staff/team" className="hover:underline">
                Staff
              </Link>
            )}
          </nav>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <Link href="/staff/account" className="hover:underline">
              {user.name}, {ROLES[user.role]}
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
