import Image from "next/image";
import { qrPath } from "../../lib/qr.ts";
import { naira } from "../../lib/rules.ts";
import type { Sheet } from "../../lib/sheets.ts";
import { COMPANY } from "../company.ts";
import { Stamp } from "./stamp.tsx";

// An invoice or waybill as it is printed. The PDF draws the same layout.

const qty = (n: string) => (Number.isFinite(Number(n)) ? Number(n).toLocaleString("en-NG", { maximumFractionDigits: 3 }) : n);
const Small = ({ children, accent }: { children: React.ReactNode; accent?: boolean }) => (
  <p className={`text-[10px] font-bold uppercase tracking-wider ${accent ? "text-accent" : "text-ink/60"}`}>{children}</p>
);

function Status({ sheet, hand }: { sheet: Sheet; hand?: boolean }) {
  if (sheet.warning) return <p className="border-2 border-danger p-3 text-center font-bold uppercase text-danger">{sheet.warning}</p>;
  if (sheet.signed) return <Signed sheet={sheet} hand={hand} />;
  if (sheet.seal) return <p className="border border-leaf px-4 py-2 text-sm font-semibold text-leaf">{sheet.seal}</p>;
  return null;
}

/** The director's signature over a line, the name under it, and the company stamp over the end of the line. */
function Signed({ sheet, hand }: { sheet: Sheet; hand?: boolean }) {
  const v = sheet.signed!;
  return (
    <div className="flex flex-col gap-4 break-inside-avoid sm:flex-row sm:items-end">
      <div className="relative w-[280px] shrink-0 pt-1">
        <Small>Authorised signature</Small>
        <div className="flex h-[72px] items-end px-2">
          {v.hand && hand ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src="/staff/signature" alt={`Signature of ${v.name}`} className="max-h-[66px] w-auto max-w-[200px]" />
          ) : !v.hand ? (
            <span className="pb-1 text-sm font-bold text-[#121c46]">p.p.</span>
          ) : null}
        </div>
        <div className="border-t border-ink" />
        <p className="mt-1 text-sm font-bold">{v.name}</p>
        <p className="text-xs text-ink/60">{v.title}, {COMPANY.name}</p>
        <Stamp date={v.stamp} size={128} className="pointer-events-none absolute -top-4 left-[150px] -rotate-[10deg] opacity-90" />
      </div>
      {sheet.seal && (
        <div className="sm:pb-6 sm:pl-12">
          <Small>Approval</Small>
          <p className="text-sm font-semibold text-leaf">{sheet.seal}</p>
        </div>
      )}
    </div>
  );
}
const Check = ({ sheet }: { sheet: Sheet }) => (
  <p className="break-all text-[10px] text-ink/60">
    {sheet.number}, version {sheet.version}. Check code {sheet.hash}
  </p>
);

export function SheetView({ sheet, hand }: { sheet: Sheet; hand?: boolean }) {
  return (
    <div className="paper bg-surface p-6 text-ink shadow-sm ring-1 ring-line print:p-0 print:shadow-none print:ring-0 sm:p-10">
      {sheet.kind === "invoice" ? <Invoice sheet={sheet} hand={hand} /> : <Waybill sheet={sheet} hand={hand} />}
    </div>
  );
}

function Invoice({ sheet, hand }: { sheet: Sheet; hand?: boolean }) {
  const v = sheet.invoice!;
  return (
    <div className="space-y-6 border-t-[6px] border-accent pt-6">
      <header className="flex flex-col justify-between gap-6 sm:flex-row">
        <div className="flex gap-4">
          <Image src="/images/rick-investments-logo.png" alt="" width={60} height={62} className="h-[62px] w-auto" />
          <div className="text-xs leading-5 text-ink/70">
            <p className="text-base font-bold text-ink">{COMPANY.name}</p>
            <p>RC {COMPANY.rc}</p>
            <p>{COMPANY.address}</p>
            <p>{COMPANY.phone}</p>
            <p>{COMPANY.email}</p>
          </div>
        </div>
        <div className="sm:text-right">
          <h1 className="text-3xl font-bold tracking-wide text-accent">INVOICE</h1>
          <dl className="mt-2 grid grid-cols-[auto_auto] gap-x-6 gap-y-0.5 text-sm sm:justify-end">
            <dt className="text-ink/60">Invoice no.</dt>
            <dd className="font-bold">{sheet.number}</dd>
            <dt className="text-ink/60">Date</dt>
            <dd className="font-semibold">{sheet.date}</dd>
            <dt className="text-ink/60">Order</dt>
            <dd className="font-semibold">{sheet.order}</dd>
          </dl>
        </div>
      </header>
      <div className="grid gap-4 border-t border-line pt-6 sm:grid-cols-2">
        <div className="bg-pale p-4">
          <Small>Bill to</Small>
          <p className="mt-1 font-bold">{v.bill_to}</p>
          {v.bill_address && <p className="whitespace-pre-line text-sm">{v.bill_address}</p>}
        </div>
        <div className="border border-line p-4 text-sm">
          <Small>Payment</Small>
          <p className="mt-1">
            Please quote <b>{sheet.number}</b> when you pay. Pay only into the account we confirm to you by phone on {COMPANY.phone}.
          </p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-ink text-[11px] uppercase tracking-wider text-white">
            <tr>
              <th className="w-8 px-2 py-2 text-left">#</th>
              <th className="px-2 py-2 text-left">Description</th>
              <th className="px-2 py-2 text-right">Quantity</th>
              <th className="px-2 py-2 text-right">Unit price</th>
              <th className="px-2 py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {sheet.items.map((item, i) => (
              <tr key={i} className="border-b border-line even:bg-pale">
                <td className="px-2 py-2">{i + 1}</td>
                <td className="px-2 py-2">{item.product}</td>
                <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                  {qty(item.quantity)} {item.unit}
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{naira(item.unit_price ?? 0)}</td>
                <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{naira(item.line_total ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col-reverse justify-between gap-6 sm:flex-row">
        <div className="max-w-sm">
          <Small>Amount in words</Small>
          <p className="mt-1 text-sm font-semibold">{v.words}</p>
        </div>
        <div className="w-full text-sm sm:w-64">
          {v.discount && (
            <>
              <p className="flex justify-between px-3 py-1">
                <span className="text-ink/60">Goods</span>
                <span className="tabular-nums">{naira(v.discount.subtotal)}</span>
              </p>
              <p className="flex justify-between px-3 py-1">
                <span className="text-ink/60">{v.discount.label}</span>
                <span className="tabular-nums">-{naira(v.discount.amount)}</span>
              </p>
            </>
          )}
          {v.tax > 0 && (
            <>
              <p className="flex justify-between px-3 py-1">
                <span className="text-ink/60">Subtotal (before VAT)</span>
                <span className="tabular-nums">{naira(v.total - v.tax)}</span>
              </p>
              <p className="flex justify-between px-3 py-1">
                <span className="text-ink/60">VAT {v.vat_percent}%</span>
                <span className="tabular-nums">{naira(v.tax)}</span>
              </p>
            </>
          )}
          <p className="flex justify-between bg-accent px-3 py-2 font-bold text-white">
            <span>TOTAL DUE</span>
            <span className="tabular-nums">{naira(v.total)}</span>
          </p>
        </div>
      </div>
      {(v.item_list || sheet.notes) && (
        <div className="text-sm">
          <Small>Notes</Small>
          <p className="mt-1 whitespace-pre-line">{[v.item_list && `Prices as approved on item list ${v.item_list}.`, sheet.notes].filter(Boolean).join(" ")}</p>
        </div>
      )}
      <Status sheet={sheet} hand={hand} />
      <p className="font-bold text-accent">Thank you for your business.</p>
      <Check sheet={sheet} />
    </div>
  );
}

function Waybill({ sheet, hand }: { sheet: Sheet; hand?: boolean }) {
  const v = sheet.waybill!;
  const box = "border border-ink p-3";
  return (
    <div className="space-y-4">
      <header className="flex items-center gap-3">
        <Image src="/images/rick-investments-logo.png" alt="" width={41} height={42} className="h-[42px] w-auto" />
        <div className="text-[11px] text-ink/70">
          <p className="text-sm font-bold text-ink">{COMPANY.name}</p>
          <p>
            RC {COMPANY.rc} · {COMPANY.address}
          </p>
          <p>
            {COMPANY.phone} · {COMPANY.email}
          </p>
        </div>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-2 bg-ink px-4 py-2.5 text-white print:bg-ink">
        <h1 className="text-lg font-bold tracking-wide">WAYBILL · {v.pickup ? "COLLECTION" : "DELIVERY"}</h1>
        <p className="font-bold">No. {sheet.number}</p>
      </div>
      <div className={`grid grid-cols-2 ${v.invoice_number ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
        {[
          ["Date", sheet.date],
          ["Order no.", sheet.order],
          ...(v.invoice_number ? [["Invoice no.", v.invoice_number]] : []),
          ["Method", v.pickup ? "Customer collects" : "We deliver"],
        ].map(([label, value]) => (
          <div key={label} className={`${box} -ml-px -mt-px`}>
            <Small>{label}</Small>
            <p className="text-sm font-bold">{value}</p>
          </div>
        ))}
      </div>
      <div className="grid sm:grid-cols-2">
        <div className={`${box} text-sm`}>
          <Small accent>From (sender)</Small>
          <p className="mt-1 font-semibold">{COMPANY.name}</p>
          <p>{COMPANY.address}</p>
          <p>{COMPANY.phone}</p>
        </div>
        <div className={`${box} -mt-px text-sm sm:-ml-px sm:mt-0`}>
          <Small accent>{v.pickup ? "To (collected by the customer)" : "To (receiver)"}</Small>
          <p className="mt-1 font-semibold">{v.customer}</p>
          <p>{v.phone}</p>
          <p className="whitespace-pre-line">{v.pickup ? "Collecting from our office" : v.address}</p>
        </div>
      </div>
      <div className="grid sm:grid-cols-3">
        {[
          [v.pickup ? "Collected by" : "Driver", v.person],
          ["Phone", v.person_phone],
          ["Vehicle", v.vehicle ?? "None"],
        ].map(([label, value]) => (
          <div key={label} className={`${box} -mt-px sm:-ml-px`}>
            <Small accent>{label}</Small>
            <p className="text-sm font-bold">{value}</p>
          </div>
        ))}
      </div>
      {sheet.scan && <ScanCode link={sheet.scan} />}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-pale text-[11px] uppercase tracking-wider">
            <tr>
              {["#", "Goods", "Quantity", "Unit", "Checked"].map((h) => (
                <th key={h} className={`border border-ink px-2 py-2 ${h === "Quantity" ? "text-right" : "text-left"}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.items.map((item, i) => (
              <tr key={i}>
                <td className="w-8 border border-line px-2 py-2">{i + 1}</td>
                <td className="border border-line px-2 py-2">{item.product}</td>
                <td className="border border-line px-2 py-2 text-right tabular-nums">{qty(item.quantity)}</td>
                <td className="border border-line px-2 py-2">{item.unit}</td>
                <td className="w-20 border border-line px-2 py-2" />
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-xs text-ink/60">
          {sheet.items.length === 1 ? "1 line" : `${sheet.items.length} lines`} of goods. No prices are shown on a waybill.
        </p>
      </div>
      {sheet.notes && (
        <div className="text-sm">
          <Small>Notes</Small>
          <p className="mt-1 whitespace-pre-line">{sheet.notes}</p>
        </div>
      )}
      <p className="text-sm">Received the goods above complete and in good condition, except as written here:</p>
      <div className="h-8 border-b border-ink/50" />
      <div className="grid gap-3 sm:grid-cols-3">
        {["Dispatched by (for the company)", v.pickup ? "Collected by" : "Driver", "Received by (customer)"].map((label) => (
          <div key={label} className={box}>
            <Small accent>{label}</Small>
            {["Name", "Signature", "Date"].map((line) => (
              <p key={line} className="mt-3 flex items-end gap-2 text-xs text-ink/60">
                <span className="w-14">{line}</span>
                <span className="h-4 flex-1 border-b border-ink/50" />
              </p>
            ))}
          </div>
        ))}
      </div>
      <Status sheet={sheet} hand={hand} />
      <Check sheet={sheet} />
    </div>
  );
}

/** Scanned at the store when the goods leave, and by the receiver when they arrive. */
function ScanCode({ link }: { link: string }) {
  const { d, size } = qrPath(link);
  return (
    <div className="flex items-center gap-4 border border-ink p-3">
      <svg viewBox={`-2 -2 ${size + 4} ${size + 4}`} className="h-24 w-24 shrink-0 bg-white" aria-label="Delivery code" shapeRendering="crispEdges">
        <path d={d} fill="#000" />
      </svg>
      <div className="text-sm">
        <p className="font-bold">Proof of delivery</p>
        <p className="text-ink/70">Scan with a phone camera when the goods leave the store, and again when they arrive. Each scan is recorded with the time.</p>
      </div>
    </div>
  );
}
