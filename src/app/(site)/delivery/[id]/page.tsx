import Link from "next/link";
import { notFound } from "next/navigation";
import { scannedWaybill } from "../actions.ts";
import { ReceiveForm } from "../receive-form.tsx";

export const dynamic = "force-dynamic";
export const metadata = { title: "Delivery", robots: { index: false } };

export default async function Delivery({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ k?: string }> }) {
  const { id } = await params;
  const { k = "" } = await searchParams;
  const doc = await scannedWaybill(id, k);
  if (!doc) notFound();
  const items = JSON.parse(doc.content).items as { product: string; quantity: string; unit: string }[];
  return (
    <div className="wrap max-w-xl py-12">
      <p className="text-sm font-semibold uppercase tracking-[0.14em] text-maize">Proof of delivery</p>
      <h1 className="mt-2 text-3xl font-bold">Waybill {doc.number}</h1>
      <p className="mt-1 text-ink/75">Order {doc.order_number}</p>
      <ul className="card mt-6 divide-y divide-line">
        {items.map((i) => (
          <li key={i.product} className="flex justify-between py-2"><span>{i.product}</span><span className="font-semibold tabular-nums">{i.quantity} {i.unit}</span></li>
        ))}
      </ul>
      <div className="card mt-6">
        <h2 className="heading">I have received these goods</h2>
        <p className="mt-1 text-sm text-ink/75">Check every line first. The time and this device are recorded.</p>
        <div className="mt-4"><ReceiveForm id={id} k={k} /></div>
      </div>
      <p className="mt-6 text-sm text-ink/70">Staff at the store: <Link href={`/staff/delivery/${id}?k=${k}`} className="underline">record that the goods left</Link>.</p>
    </div>
  );
}
