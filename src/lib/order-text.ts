import { STATUSES, naira, sourceName, type RequestedItem, type Status } from "./rules.ts";

/**
 * An order as plain text, for a copy kept on WhatsApp. The total is only included when the person sending it may
 * see prices.
 */
export function orderText(order: Record<string, any>, items: RequestedItem[], total: number | null, link: string): string {
  const placed = new Date(order.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });
  const lines = [
    `*Rick Investments order ${order.number}*`,
    `Placed: ${placed}`,
    `Customer: ${order.customer_name}, ${order.customer_phone}`,
    order.fulfilment === "pickup" ? "Pickup" : `Delivery to ${order.delivery_state || "Lagos"}${order.address ? `: ${order.address}` : ""}`,
    "",
    "Items:",
    ...items.map((i) => `- ${i.product}: ${i.quantity} ${i.unit}`),
    ...(total !== null ? ["", `Total: ${naira(total)}`] : []),
    "",
    `Placed by: ${order.source === "website" ? "the customer, on the website" : `${order.submitted_by_name} (${sourceName(order.source)})`}`,
    ...(order.attributed_to_name ? [`Sale brought by: ${order.attributed_to_name}`] : []),
    `Status: ${STATUSES[order.status as Status]}`,
    ...(order.notes ? [`Notes: ${order.notes}`] : []),
    "",
    link,
  ];
  return lines.join("\n");
}
