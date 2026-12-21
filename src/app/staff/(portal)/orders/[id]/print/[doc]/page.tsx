import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "../../../../../../../lib/db.ts";
import { requireUser } from "../../../../../../../lib/session.ts";
import { getOrder } from "../../../../../../../lib/workflow.ts";
import { COMPANY } from "../../../../../../company.ts";
import { DocumentView } from "../../../../../document.tsx";
import { PrintButton } from "../../../../../forms.tsx";
import { PdfLink } from "../../../../../pieces.tsx";
import { SheetView } from "../../../../../sheet-view.tsx";
import { invoiceFor } from "../../../../../../../lib/papers.ts";
import { sheetOf } from "../../../../../../../lib/sheets.ts";

export default async function PrintPage({
  params,
}: {
  params: Promise<{ id: string; doc: string }>;
}) {
  const user = await requireUser();
  const { id, doc: docId } = await params;
  const docs = (await getOrder(await db(), user, id))?.docs ?? [];
  const doc = docs.find((d) => d.id === docId);
  if (!doc) notFound();
  const sheet =
    doc.kind === "item_list" ? null : sheetOf(doc, invoiceFor(docs));
  const final =
    (doc.status === "signed" || doc.status === "approved") && !doc.replaced;
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between print:hidden">
        <Link href={`/staff/orders/${id}`} className="underline">
          Back to order
        </Link>
        <div className="flex items-center gap-3">
          <PdfLink what="doc" with={{ order: id, id: docId }} />
          <PrintButton />
        </div>
      </div>
      {sheet ? (
        <SheetView sheet={sheet} />
      ) : (
        <>
          <header className="flex items-center gap-5 border-b border-ink/40 pb-5">
            <Image
              src="/images/rick-investments-logo.png"
              alt=""
              width={87}
              height={90}
            />
            <div className="text-sm">
              <p className="text-lg font-bold">{COMPANY.name}</p>
              <p>RC {COMPANY.rc}</p>
              <p>{COMPANY.address}</p>
              <p>
                {COMPANY.phone}, {COMPANY.email}
              </p>
            </div>
          </header>
          {!final && (
            <p className="border-2 border-red-800 p-3 font-bold text-red-800">
              {doc.replaced ? "REPLACED BY A NEWER VERSION." : "NOT SIGNED."}{" "}
              NOT VALID.
            </p>
          )}
          <DocumentView doc={doc} />
        </>
      )}
    </div>
  );
}
