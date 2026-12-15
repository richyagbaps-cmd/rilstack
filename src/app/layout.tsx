import type { Metadata } from "next";
import { COMPANY } from "./company";
import "../styles/globals.css";

export const metadata: Metadata = {
  title: { default: COMPANY.name, template: `%s | ${COMPANY.name}` },
  description: `${COMPANY.name}, a consumables trading company in Lagos, Nigeria. Food, supplements, agricultural products and field contracts.`,
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
