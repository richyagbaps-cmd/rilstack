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
        <h3 className="text-lg font-semibold">
          {DOCS[doc.kind as DocKind]} {doc.number}
        </h3>
        <p className="text-sm text-slate-600">
          Version {doc.version}. {DOC_STATUSES[doc.status as DocStatus]}. Prepared by {doc.created_by_name},{" "}
          {when(doc.created_at)}.
        </p>
      </div>
      {facts.length > 0 && (
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-slate-600">{label}</dt>
              <dd className="whitespace-pre-line break-words">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-400 text-left">
              <th className="py-2 pr-3 font-medium">Product</th>
              <th className="py-2 pr-3 text-right font-medium">Quantity</th>
              {priced && <th className="py-2 pr-3 text-right font-medium">Unit price</th>}
              {priced && <th className="py-2 text-right font-medium">Total</th>}
            </tr>
          </thead>
          <tbody>
            {items.map((item, i) => (
              <tr key={i} className="border-b border-slate-200">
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
              <tr className="font-semibold">
                <td className="py-2" colSpan={3}>
                  Total
                </td>
                <td className="py-2 text-right tabular-nums">{naira(content.total)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {doc.signed_at && (
        <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">
          Signed by {doc.signer_name}, {when(doc.signed_at)}, version {doc.version}.
        </p>
      )}
      <p className="break-all text-xs text-slate-600">Document hash: {doc.hash}</p>
    </div>
  );
}
