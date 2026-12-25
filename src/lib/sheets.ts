import { scanLink } from "./qr.ts";
import type { Row } from "./db.ts";
import type { PricedItem } from "./rules.ts";
import { stampDate } from "./stamp.ts";

// What a printed invoice or waybill says, worked out once so the screen and the PDF never differ.

export type Sheet = {
  kind: "invoice" | "waybill";
  number: string;
  date: string;
  order: string;
  version: number;
  /** Not signed, or replaced: said on the page in big letters. */
  warning?: string;
  /** Who signed, and when. */
  seal?: string;
  /** On a signed, valid document: the name under the signature, the date on the stamp, and whether the director's own signature goes on it. */
  signed?: { name: string; title: string; stamp: string; hand: boolean };
  hash: string;
  /** On a signed waybill: the link its QR code opens. */
  scan?: string;
  notes?: string;
  items: { product: string; quantity: string; unit: string; unit_price?: number; line_total?: number }[];
  invoice?: {
    bill_to: string;
    bill_address?: string;
    item_list?: string;
    total: number;
    tax: number;
    vat_percent?: number;
    discount?: { label: string; amount: number; subtotal: number };
    words: string;
  };
  waybill?: {
    pickup: boolean;
    customer: string;
    phone: string;
    address?: string;
    person: string;
    person_phone: string;
    vehicle?: string;
    /** The invoice for the same order, for reference. */
    invoice_number?: string;
  };
};

export const longDate = (date: string | Date) =>
  new Date(date).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long", year: "numeric" });

export function sheetOf(doc: Row, invoiceNumber?: string): Sheet {
  const c = JSON.parse(doc.content);
  const final = (doc.status === "signed" || doc.status === "approved") && !doc.replaced;
  const base = {
    number: doc.number as string,
    date: longDate(doc.signed_at ?? doc.created_at),
    order: c.order as string,
    version: Number(doc.version),
    warning: final ? undefined : doc.replaced ? "Replaced by a newer version. Not valid." : "Not signed. Not valid.",
    seal: doc.signed_at
      ? doc.auth_method === "migration"
        ? `Brought in from old records, ${longDate(doc.signed_at)}`
        : `Approved by ${doc.signer_name}${doc.signer_role === "stand-in" ? " on behalf of the director" : ", Director"}, ${longDate(doc.signed_at)}`
      : undefined,
    ...(final && doc.signed_at && {
      signed: {
        name: String(doc.signer_name ?? ""),
        title: doc.signer_role === "stand-in" ? "For the director" : "Director",
        stamp: stampDate(doc.signed_at),
        hand: doc.signer_role !== "stand-in",
      },
    }),
    hash: doc.hash as string,
    ...(final && doc.kind === "waybill" && { scan: scanLink(String(doc.id), String(doc.hash)) }),
    notes: c.notes || undefined,
    items: c.items as PricedItem[],
  };
  if (doc.kind === "invoice") {
    return {
      ...base, kind: "invoice",
      invoice: { bill_to: c.bill_to, bill_address: c.bill_address || undefined, item_list: c.item_list, total: c.total, tax: c.tax ?? 0, vat_percent: c.vat_percent, ...(c.discount && { discount: { ...c.discount, subtotal: c.subtotal } }), words: nairaInWords(c.total) },
    };
  }
  return {
    ...base, kind: "waybill",
    waybill: {
      pickup: c.method === "pickup", customer: c.customer_name, phone: c.customer_phone, address: c.address || undefined,
      person: c.person, person_phone: c.person_phone, vehicle: c.vehicle || undefined, invoice_number: c.invoice || invoiceNumber,
    },
  };
}

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

function hundreds(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  const tail = rest < 20 ? ONES[rest] : TENS[Math.floor(rest / 10)] + (rest % 10 ? `-${ONES[rest % 10]}` : "");
  if (!h) return tail;
  return `${ONES[h]} hundred${rest ? ` and ${tail}` : ""}`;
}

function wholeWords(n: number): string {
  if (n === 0) return "zero";
  const parts: string[] = [];
  const scales: [number, string][] = [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"], [1e3, "thousand"], [1, ""]];
  let left = n;
  for (const [size, name] of scales) {
    const chunk = Math.floor(left / size);
    left %= size;
    if (!chunk) continue;
    // "one million and fifty" reads the way people say it.
    const words = hundreds(chunk);
    parts.push(size === 1 && parts.length && chunk < 100 ? `and ${words}` : name ? `${words} ${name}` : words);
  }
  return parts.join(", ").replace(", and", " and");
}

/** 125050 kobo -> "One thousand, two hundred and fifty naira, fifty kobo only". */
export function nairaInWords(kobo: number): string {
  const whole = Math.floor(Math.abs(kobo) / 100);
  const k = Math.abs(kobo) % 100;
  const text = `${wholeWords(whole)} naira${k ? `, ${wholeWords(k)} kobo` : ""} only`;
  return text[0].toUpperCase() + text.slice(1);
}
