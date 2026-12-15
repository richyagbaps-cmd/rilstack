import type { Metadata } from "next";
import { isTestMode } from "../../lib/test-mode.ts";

export const metadata: Metadata = {
  title: "Staff",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {isTestMode() && (
        <p className="bg-amber-100 px-5 py-2 text-center text-sm text-amber-950">
          <strong>Test version.</strong> Orders here are not saved permanently. Do not enter real
          customers or payments.
        </p>
      )}
      {children}
    </>
  );
}
