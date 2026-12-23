import type { Row } from "../lib/db.ts";
import type { Site } from "../lib/catalog.ts";
import { COMPANY } from "./company.ts";

/** What the website says until the director changes it at /staff/site. */
const DEFAULTS: Site = {
  intro:
    "We trade fish, food, supplements and agricultural products, and take on field contracts. Based in Okota, Lagos.",
  about: `${COMPANY.name} is a consumables trading company in Lagos, Nigeria, registered with the Corporate Affairs Commission under RC ${COMPANY.rc}.\n\nWe trade frozen fish, stockfish, raw food items, packaged food, supplements and general agricultural products, and we take on field-related contracts.`,
  hotlines: [COMPANY.phone],
  whatsapp: COMPANY.phone,
  hours: "Monday to Sunday, 6am to 6pm",
  address: COMPANY.address,
  email: COMPANY.email,
  services: [
    { title: "Frozen fish and stockfish", text: "Mackerel, herring, hake, croaker and stockfish, by the pack or by the kilo." },
    { title: "Raw food items", text: "Unprocessed food items, traded in their raw form." },
    { title: "Packaged food items", text: "Food items that are packed and ready for sale." },
    { title: "Supplements", text: "Health and food supplements." },
    { title: "Agricultural products", text: "General agricultural products." },
    { title: "Field contracts", text: "All kinds of field-related contracts." },
  ],
};

// If the database cannot be reached, a running site keeps its last good page because this
// throws. Only while building is there no page yet, so the built-in text is used.
async function fetchRows(sql: string): Promise<Row[]> {
  const building = process.env.NEXT_PHASE === "phase-production-build";
  if (!process.env.ORDERS_DATABASE_URL && process.env.NODE_ENV === "production") return [];
  try {
    const { db } = await import("../lib/db.ts");
    return await (await db()).query(sql);
  } catch (error) {
    if (!building) throw error;
    console.warn("The website was built without the database:", (error as Error).message);
    return [];
  }
}

// These two views are all that the public website can read.
export async function getSite(): Promise<Site> {
  const [row] = await fetchRows("select value from ops.public_site");
  return { ...DEFAULTS, ...(row?.value as Site | undefined) };
}
export const getProducts = () =>
  fetchRows("select name, description, availability, unit, price_kobo, unit_kg, id, has_image, category from ops.public_products order by lower(name)");

export const telephone = (number: string) => `tel:${number.replace(/[^+\d]/g, "")}`;

/** A WhatsApp chat with the number, with a first message already typed. A Nigerian 0... number becomes +234. */
export function whatsapp(number: string, message = "Hello Rick Investments, I would like to ask about an order.") {
  let digits = number.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `234${digits.slice(1)}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/** Directions to the office. */
export const mapLink = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
