// Names, money and "who is this waiting on". Safe to use in the browser.
export const ROLES = {
  field_marketer: "Marketer",
  marketing_officer: "Sales rep",
  marketing_manager: "Marketing manager",
  director: "Director",
  accountant: "Accountant",
  warehouse: "Warehouse",
} as const;
export type Role = keyof typeof ROLES;
export type User = {
  id: string;
  name: string;
  email: string;
  role: Role;
  extra_roles?: Role[];
  /** A temporary stand-in for the director at the three gates, and nothing else. */
  signs?: boolean;
};
export const rolesOf = (user: User): Role[] => [...new Set([user.role, ...(user.extra_roles ?? [])])];
export const has = (user: User, ...roles: Role[]) => rolesOf(user).some((role) => roles.includes(role));
/** The director may do every role's work. It is recorded as done by the director. */
export const covers = (user: User, role: Role) => has(user, role) || has(user, "director");
/** The roles a sale can belong to. */
export const SELLERS: Role[] = ["field_marketer", "marketing_officer", "marketing_manager", "director"];
export const seesPrices = (user: User) =>
  has(user, "marketing_manager", "accountant", "director") || !!user.signs;

/** Where an order came from, and who corrects it if it is returned. */
export const SOURCES: Record<string, Role> = {
  field_marketer: "field_marketer",
  officer: "marketing_officer",
  manager: "marketing_manager",
  director: "director",
  website: "marketing_manager",
};
/** Who to show an order as coming from. */
export const sourceName = (source: string) =>
  source === "website" ? "website" : ROLES[SOURCES[source]].toLowerCase();

export const STATUSES = {
  submitted: "Submitted",
  returned: "Returned to sender",
  accepted: "Accepted, item list needed",
  item_list_review: "Item list review",
  items_approved: "Items approved",
  payment_confirmed: "Payment confirmed",
  invoice_review: "Invoice review",
  invoice_signed: "Invoice signed",
  invoice_recorded: "Invoice recorded",
  goods_loaded: "Goods loaded",
  waybill_review: "Waybill review",
  waybill_signed: "Waybill signed",
  dispatched: "Dispatched",
  picked_up: "Picked up",
  completed: "Completed",
  cancelled: "Cancelled",
} as const;
export type Status = keyof typeof STATUSES;

export const DOCS = {
  item_list: "Item list",
  invoice: "Invoice",
  waybill: "Waybill",
} as const;
export type DocKind = keyof typeof DOCS;
export const DOC_STATUSES = {
  in_review: "With the director",
  queried: "Queried",
  rejected: "Rejected, void",
  superseded: "Replaced by a newer version",
  approved: "Approved",
  signed: "Signed",
} as const;
export type DocStatus = keyof typeof DOC_STATUSES;

export const GATES: Partial<Record<Status, { kind: DocKind; author: Role }>> = {
  item_list_review: { kind: "item_list", author: "marketing_manager" },
  invoice_review: { kind: "invoice", author: "accountant" },
  waybill_review: { kind: "waybill", author: "warehouse" },
};

/** Who has to act next, and what they have to do. */
export function waitingOn(
  status: Status,
  docStatus: DocStatus | null,
  source: string,
  fulfilment: string,
  refund: { requested?: boolean; due?: boolean } = {},
): { role: Role; task: string } | null {
  if (refund.requested) return { role: "director", task: "Decide on the refund request" };
  if (refund.due) return { role: "accountant", task: "Pay the refund" };
  const gate = GATES[status];
  if (gate) {
    const name = DOCS[gate.kind].toLowerCase();
    if (docStatus === "queried")
      return { role: gate.author, task: `Answer the query on the ${name}` };
    if (docStatus === "rejected")
      return { role: gate.author, task: `Correct the rejected ${name}` };
    return {
      role: "director",
      task: gate.kind === "item_list" ? `Review the ${name}` : `Sign the ${name}`,
    };
  }
  switch (status) {
    case "submitted":
      return { role: "marketing_manager", task: "Accept and price, or return" };
    case "returned":
      return {
        role: SOURCES[source] ?? "field_marketer",
        task: "Correct and resubmit",
      };
    case "accepted":
      return { role: "marketing_manager", task: "Prepare the item list" };
    case "items_approved":
      return { role: "accountant", task: "Record and confirm payment" };
    case "payment_confirmed":
      return { role: "accountant", task: "Generate the invoice" };
    case "invoice_signed":
      return { role: "accountant", task: "Record the signed invoice" };
    case "invoice_recorded":
      return { role: "warehouse", task: "Load the goods" };
    case "goods_loaded":
      return { role: "warehouse", task: "Prepare the waybill" };
    case "waybill_signed":
      return {
        role: "warehouse",
        task: fulfilment === "pickup" ? "Hand over for pickup" : "Dispatch the goods",
      };
    case "dispatched":
    case "picked_up":
      return { role: "warehouse", task: "Mark as completed" };
    default:
      return null;
  }
}

export function canCancel(role: Role, status: Status, paymentConfirmed: boolean) {
  if (status === "completed" || status === "cancelled") return false;
  return role === "director" || (role === "marketing_manager" && !paymentConfirmed);
}

/** `price` is what the website showed the customer, in naira. */
export type RequestedItem = { product: string; quantity: string; unit: string; price?: string };
export type PricedItem = RequestedItem & { unit_price: number; line_total: number };

/** "1,250.50" -> 125050 kobo, or null if it is not a valid amount. */
export function parseNaira(value: string): number | null {
  const text = value.replace(/[₦,\s]/g, "");
  if (!/^\d{1,11}(\.\d{1,2})?$/.test(text)) return null;
  const [whole, part = ""] = text.split(".");
  return Number(whole) * 100 + Number(part.padEnd(2, "0"));
}

/** Quantity in thousandths, so 2.5 bags is exact. */
export function parseQuantity(value: string): number | null {
  const text = value.replace(/[,\s]/g, "");
  if (!/^\d{1,7}(\.\d{1,3})?$/.test(text)) return null;
  const [whole, part = ""] = text.split(".");
  const milli = Number(whole) * 1000 + Number(part.padEnd(3, "0"));
  return milli > 0 ? milli : null;
}

export function lineTotal(quantityMilli: number, unitKobo: number): number {
  return Number(
    (BigInt(quantityMilli) * BigInt(unitKobo) + BigInt(500)) / BigInt(1000),
  );
}

export const naira = (kobo: number) =>
  (kobo < 0 ? "-₦" : "₦") +
  (Math.abs(kobo) / 100).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export const when = (date: string | Date) =>
  new Date(date).toLocaleString("en-GB", {
    timeZone: "Africa/Lagos",
    dateStyle: "medium",
    timeStyle: "short",
  });

export const today = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });

export function age(since: string | Date, now = Date.now()) {
  const hours = Math.max(0, (now - new Date(since).getTime()) / 3_600_000);
  if (hours < 1) return "under 1 hour";
  if (hours < 24) return `${Math.floor(hours)} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day" : `${days} days`;
}

/** Kobo for one kilo of something sold in packs, rounded up so that kilos never undercut the pack. */
export const kiloPrice = (packKobo: number, packKilos: number) => Math.ceil(Math.round((packKobo / packKilos) * 1000) / 1000);

/** "5%" or "10,000": the discount in kobo on a subtotal, its label, or a reason it cannot be read. */
export function discountOf(entry: string, subtotal: number): { amount: number; label: string } | { error: string } | null {
  const value = entry.trim();
  if (!value) return null;
  if (value.endsWith("%")) {
    const percent = Number(value.slice(0, -1).trim());
    if (!(percent > 0 && percent < 100)) return { error: "Enter a discount between 0% and 100%." };
    return { amount: Math.round((subtotal * percent) / 100), label: `Discount ${percent}%` };
  }
  const amount = parseNaira(value);
  if (!amount) return { error: "Enter the discount as an amount, such as 10000, or a percentage, such as 5%." };
  if (amount >= subtotal) return { error: "The discount must be less than the total." };
  return { amount, label: "Discount" };
}
