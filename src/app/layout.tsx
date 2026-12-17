import type { Metadata } from "next";
import { Bagel_Fat_One, Figtree } from "next/font/google";
import { COMPANY } from "./company";
import "../styles/globals.css";

const body = Figtree({ subsets: ["latin"], variable: "--font-body" });
const fat = Bagel_Fat_One({ weight: "400", subsets: ["latin"], variable: "--font-fat" });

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
    <html lang="en" className={`${body.variable} ${fat.variable}`}>
      <body>{children}</body>
    </html>
  );
}
