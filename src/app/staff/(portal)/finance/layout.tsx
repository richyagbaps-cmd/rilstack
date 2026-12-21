import { redirect } from "next/navigation";
import { canSeeFinance } from "../../../../lib/finance.ts";
import { isOffline } from "../../../../lib/offline.ts";
import { requireUser } from "../../../../lib/session.ts";
import { Tabs } from "../../nav.tsx";

const PAGES: [string, string][] = [
  ["/staff/finance", "Overview"], ["/staff/finance/journal", "Journal"], ["/staff/finance/bills", "Bills"],
  ["/staff/finance/bank", "Bank matching"], ["/staff/finance/accounts", "Accounts and months"],
  ["/staff/finance/report", "Statements and lists"],
  ["/staff/finance/plan", "Business plan"], ["/staff/finance/practice", "Demo year"],
];

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  if (!canSeeFinance(await requireUser())) redirect("/staff");
  return (
    <>
      <Tabs pages={isOffline() ? [["/staff/finance/assistant", "Assistant"], ...PAGES] : [...PAGES, ["/staff/finance/assistant", "Assistant"], ["/staff/finance/import", "Bring in old records"]]} label="Finance" />
      {children}
    </>
  );
}
