import { db } from "../../../lib/db.ts";
import { PAPERS } from "../../../lib/papers.ts";
import { makePdf } from "../../../lib/pdf.ts";
import { noteRead, requireUser } from "../../../lib/session.ts";
import { handSignature } from "../../../lib/signature.ts";

export const maxDuration = 60;

/** Anything on a staff screen, as a PDF. If someone can see it, they can download it, and that is logged. */
export async function GET(request: Request) {
  const user = await requireUser();
  const search = Object.fromEntries(new URL(request.url).searchParams);
  const make = Object.hasOwn(PAPERS, search.what ?? "") ? PAPERS[search.what] : null;
  const database = await db();
  const paper = make && (await make(database, user, search));
  if (!paper) return new Response("Not found", { status: 404 });
  await noteRead(user, `Downloaded a PDF: ${paper.title}`);
  const { file, title, about, blocks, bare } = paper;
  const signs = blocks.some((b) => b.kind === "sheet" && b.sheet.signed?.hand);
  const hand = signs ? await handSignature(database.query) : null;
  return new Response(new Uint8Array(await makePdf({ title, about, blocks, bare, hand, by: user.name })), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${file.replace(/[^\w.-]/g, "-")}.pdf"`, "Cache-Control": "no-store" },
  });
}
