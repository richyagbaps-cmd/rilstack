import { db } from "../../../../lib/db.ts";

/** The picture of a product shown on the website. Only products on the website can be fetched. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const [row] = await (await db()).query(
    `select p.image, p.image_type from ops.products p join ops.public_products v on v.id = p.id
     where p.id = $1::uuid and p.image is not null`,
    [id],
  );
  if (!row) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(row.image as Buffer), {
    headers: {
      "Content-Type": String(row.image_type),
      "Cache-Control": "public, max-age=300, stale-while-revalidate=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
