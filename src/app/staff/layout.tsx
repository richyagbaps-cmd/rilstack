import type { Metadata } from "next";
import { isOffline } from "../../lib/offline.ts";
import { isTestMode } from "../../lib/test-mode.ts";

export const metadata: Metadata = {
  title: "Staff",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  // Online, a missing database closes the staff area. It never falls back to the test version.
  if (!process.env.ORDERS_DATABASE_URL && !isTestMode() && !isOffline()) {
    return (
      <main className="desk mx-auto max-w-md px-5 py-24">
        <h1 className="title">Staff area</h1>
        <p className="mt-4 text-ink/75">
          The order system is not set up yet. Please check back later.
        </p>
      </main>
    );
  }
  return (
    <div className="desk">
      {isTestMode() && (
        <p className="bg-amber-100 px-5 py-2 text-center text-sm text-amber-950">
          <strong>Test version.</strong> These orders are only on this computer. Do not enter real customers
          or payments.
        </p>
      )}
      {children}
    </div>
  );
}
