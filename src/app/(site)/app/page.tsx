import type { Metadata } from "next";
import Link from "next/link";
import { GetApp } from "../../get-app.tsx";
import { PageHead } from "../sections.tsx";

export const metadata: Metadata = {
  title: "Staff app",
  description: "Install the Rick Investments Limited staff app on Android, iPhone, iPad or a computer.",
  robots: { index: false },
};

export default function Page() {
  return (
    <>
      <PageHead title="Staff app">For Rick Investments staff. Install it once and open it like any other app, on a phone or a computer.</PageHead>
      <div className="wrap grid items-start gap-12 py-14 md:grid-cols-[1.4fr_1fr] md:py-20">
        <GetApp open />
        <div className="card space-y-3 text-sm">
          <p className="font-semibold">Good to know</p>
          <ul className="soft list-disc space-y-2 pl-5">
            <li>It works on Android phones, iPhones, iPads, and Windows and Mac computers.</li>
            <li>You log in with the email and password the director gave you.</li>
            <li>It is free and does not go through the Play Store or App Store.</li>
            <li>Updates arrive by themselves. There is nothing to update by hand.</li>
          </ul>
          <p>
            <Link href="/staff" className="font-semibold text-accent underline">
              Or open the staff login in this browser
            </Link>
          </p>
        </div>
      </div>
    </>
  );
}
