import { redirect } from "next/navigation";
import { canSeeFinance } from "../../../../lib/finance.ts";
import { requireUser } from "../../../../lib/session.ts";
import { Tabs } from "../../nav.tsx";

const PAGES: [string, string][] = [
  ["/staff/finance", "Overview"], ["/staff/finance/journal", "Journal"], ["/staff/finance/bills", "Bills"],
  ["/staff/finance/bank", "Bank matching"], ["/staff/finance/accounts", "Accounts and months"],
  ["/staff/finance/report", "Reports"],
  ["/staff/finance/plan", "Business plan"], ["/staff/finance/practice", "Practice year"],
];

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  if (!canSeeFinance(await requireUser())) redirect("/staff");
  return (
    <>
      <Tabs pages={PAGES} label="Finance" />
      {children}
    </>
  );
}
