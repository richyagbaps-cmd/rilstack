import Link from "next/link";
import { redirect } from "next/navigation";
import { canSeeFinance } from "../../../../lib/finance.ts";
import { requireUser } from "../../../../lib/session.ts";

const PAGES = [
  ["", "Overview"], ["/journal", "Journal"], ["/bills", "Bills"], ["/bank", "Bank matching"],
  ["/accounts", "Accounts and months"], ["/report", "Reports"],
];

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  if (!canSeeFinance(await requireUser())) redirect("/staff");
  return (
    <>
      <nav className="mb-8 flex flex-wrap gap-x-5 gap-y-2 border-b border-slate-200 pb-3 text-sm print:hidden" aria-label="Finance">
        {PAGES.map(([path, label]) => (
          <Link key={path} href={`/staff/finance${path}`} className="hover:underline">
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </>
  );
}
