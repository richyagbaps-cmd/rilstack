import type { Row } from "../../lib/db.ts";
import { DOCS, DOC_STATUSES, naira, when, type DocKind, type DocStatus, type PricedItem } from "../../lib/rules.ts";

/** One version of an item list, invoice or waybill, on screen and in print. */
export function DocumentView({ doc }: { doc: Row }) {
  const content = JSON.parse(doc.content);
  const items = content.items as PricedItem[];
  const priced = doc.kind !== "waybill";
  const facts: [string, string][] = (
    doc.kind === "invoice"
      ? [
          ["Order", content.order],
          ["From item list", content.item_list],
          ["Bill to", content.bill_to],
          ["Address", content.bill_address],
          ["Notes", content.notes],
        ]
      : doc.kind === "waybill"
        ? [
            ["Order", content.order],
            ["Method", content.method === "pickup" ? "Customer pickup" : "Delivery"],
            ["Customer", `${content.customer_name}, ${content.customer_phone}`],
            ["Address", content.address],
            [content.method === "pickup" ? "Collected by" : "Driver", `${content.person}, ${content.person_phone}`],
            ["Vehicle", content.vehicle],
            ["Notes", content.notes],
          ]
        : []
  ).filter(([, value]) => value) as [string, string][];

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-bold">
          {DOCS[doc.kind as DocKind]} {doc.number}
        </h3>
        <p className="text-sm text-ink/75">
          Version {doc.version}. {DOC_STATUSES[doc.status as DocStatus]}
          {doc.replaced && doc.status !== "superseded" && ", then replaced by a newer version"}. Prepared by {doc.created_by_name},{" "}
          {when(doc.created_at)}.
        </p>
      </div>
      {facts.length > 0 && (
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-ink/75">{label}</dt>
              <dd className="whitespace-pre-line break-words">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-ink/40 text-left">
              <th className="py-2 pr-3 font-medium">Product</th>
              <th className="py-2 pr-3 text-right font-medium">Quantity</th>
              {priced && <th className="py-2 pr-3 text-right font-medium">Unit price</th>}
              {priced && <th className="py-2 text-right font-medium">Total</th>}
            </tr>
          </thead>
          <tbody>
            {items.map((item, i) => (
              <tr key={i} className="border-b border-ink/10">
                <td className="py-2 pr-3">{item.product}</td>
                <td className="py-2 pr-3 text-right tabular-nums">
                  {item.quantity} {item.unit}
                </td>
                {priced && <td className="py-2 pr-3 text-right tabular-nums">{naira(item.unit_price)}</td>}
                {priced && <td className="py-2 text-right tabular-nums">{naira(item.line_total)}</td>}
              </tr>
            ))}
          </tbody>
          {priced && (
            <tfoot>
              {content.discount && (
                <tr>
                  <td className="py-2" colSpan={3}>{content.discount.label} (goods {naira(content.subtotal)})</td>
                  <td className="py-2 text-right tabular-nums">-{naira(content.discount.amount)}</td>
                </tr>
              )}
              {content.delivery && (
                <tr>
                  <td className="py-2" colSpan={3}>{content.delivery.label}</td>
                  <td className="py-2 text-right tabular-nums">{naira(content.delivery.amount)}</td>
                </tr>
              )}
              <tr className="font-semibold">
                <td className="py-2" colSpan={3}>
                  Total
                </td>
                <td className="py-2 text-right tabular-nums">{naira(content.total)}</td>
              </tr>
              {content.tax > 0 && (
                <tr>
                  <td colSpan={3}>Includes VAT at {content.vat_percent}%</td>
                  <td className="text-right tabular-nums">{naira(content.tax)}</td>
                </tr>
              )}
            </tfoot>
          )}
        </table>
      </div>
      {doc.signed_at && (
        <p className="rounded-lg bg-mint px-4 py-3 text-sm font-medium">
          {doc.auth_method === "migration"
            ? "Auto-signed (migration): brought in from old records"
            : `Signed by ${doc.signer_name}${doc.signer_role === "stand-in" ? " for the director" : ""}`}
          , {when(doc.signed_at)}, version {doc.version}.
        </p>
      )}
      <p className="break-all text-xs text-ink/75">Document hash: {doc.hash}</p>
    </div>
  );
}

const FIELDS: Record<string, string> = {
  bill_to: "Bill to", bill_address: "Address", notes: "Notes", person: "Person", person_phone: "Phone",
  vehicle: "Vehicle", address: "Delivery address", method: "Method", total: "Total",
};

/** What a new version changed, so a second review does not mean reading it all again. */
export function Changes({ before, after }: { before: Row; after: Row }) {
  const [old, now] = [JSON.parse(before.content), JSON.parse(after.content)];
  const show = (key: string, value: unknown) =>
    key === "total" ? naira(Number(value)) : String(value || "nothing");
  const line = (item?: PricedItem) =>
    item &&
    `${item.quantity} ${item.unit} ${item.product}${item.unit_price ? ` at ${naira(item.unit_price)}` : ""}`;
  const rows: [string, string | undefined, string | undefined][] = [];
  for (let i = 0; i < Math.max(old.items.length, now.items.length); i++) {
    const [a, b] = [line(old.items[i]), line(now.items[i])];
    if (a !== b) rows.push([`Item ${i + 1}`, a, b]);
  }
  for (const [key, label] of Object.entries(FIELDS)) {
    if ((old[key] ?? "") !== (now[key] ?? "")) rows.push([label, show(key, old[key]), show(key, now[key])]);
  }
  return (
    <div className="rounded-lg bg-note p-4 text-sm">
      <h3 className="font-semibold">
        Changed since version {before.version} ({DOC_STATUSES[before.status as DocStatus].toLowerCase()})
      </h3>
      {rows.length === 0 && <p className="mt-1">Nothing in the document itself.</p>}
      <ul className="mt-2 space-y-2">
        {rows.map(([label, a, b]) => (
          <li key={label}>
            <span className="font-medium">{label}: </span>
            {a ? <del>{a}</del> : "added"} {b ? <ins className="font-semibold no-underline">{b}</ins> : "removed"}
          </li>
        ))}
      </ul>
    </div>
  );
}
