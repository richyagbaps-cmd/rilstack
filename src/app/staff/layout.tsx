import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Staff",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  if (process.env.VERCEL && !process.env.ORDERS_DATABASE_URL) {
    return (
      <main className="mx-auto max-w-md px-5 py-24">
        <h1 className="text-2xl font-bold">Staff area</h1>
        <p className="mt-4 text-slate-600">
          The order system is not set up yet. Please check back later.
        </p>
      </main>
    );
  }
  return children;
}
