import type { Metadata } from "next";
import { Figtree, Hepta_Slab } from "next/font/google";
import { COMPANY } from "./company";
import "../styles/globals.css";

const body = Figtree({ subsets: ["latin"], variable: "--font-body" });
const slab = Hepta_Slab({ subsets: ["latin"], variable: "--font-slab" });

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
    <html lang="en" className={`${body.variable} ${slab.variable}`}>
      <body>{children}</body>
    </html>
  );
}
