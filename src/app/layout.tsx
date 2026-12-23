import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { COMPANY } from "./company";
import "../styles/globals.css";

// One family everywhere: the system face on Apple devices, Inter on the rest.
const body = Inter({ subsets: ["latin"], variable: "--font-body" });

export const viewport = { themeColor: "#000000" };

export const metadata: Metadata = {
  title: { default: COMPANY.name, template: `%s | ${COMPANY.name}` },
  description: `${COMPANY.name}, a consumables trading company in Lagos, Nigeria. Food, supplements, agricultural products and field contracts.`,
  icons: { icon: [{ url: "/favicon.png", type: "image/png" }, { url: "/favicon.ico" }], apple: "/apple-touch-icon.png" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
