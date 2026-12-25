import type { Query, Row } from "./db.ts";

// The director's handwritten signature. It lives in the database, never in the code, so it is not public.

const PNG = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/;
const MAX_BYTES = 400_000;

/** The signature as PNG bytes, or null if none has been added yet. */
export async function handSignature(q: Query): Promise<Buffer | null> {
  const [row] = await q("select value->>'png' as png from ops.settings where key = 'signature'");
  return row?.png ? Buffer.from(row.png, "base64") : null;
}

/** True if a signed document should carry the handwritten signature: signed by a director, not by a stand-in. */
export const handSigned = (doc: Row) => Boolean(doc.signed_at) && doc.signer_role !== "stand-in";

/** Checks a cleaned-up signature from the browser and stores it. Returns an error to show, or null. */
export async function storeSignature(q: Query, userId: string, dataUrl: string): Promise<string | null> {
  const m = PNG.exec(dataUrl.trim());
  if (!m) return "That is not a picture we can use. Choose a photo of the signature.";
  const bytes = Buffer.from(m[1], "base64");
  if (bytes.length > MAX_BYTES) return "The picture is too big. Crop it closer to the signature.";
  if (bytes.subarray(1, 4).toString() !== "PNG") return "That is not a picture we can use.";
  await q(
    `insert into ops.settings (key, value) values ('signature', $1::jsonb)
     on conflict (key) do update set value = excluded.value`,
    [JSON.stringify({ png: m[1], by: userId, at: new Date().toISOString() })],
  );
  return null;
}

/** Whether a signature has been added, without loading the picture. */
export async function hasSignature(q: Query): Promise<boolean> {
  const [row] = await q("select 1 from ops.settings where key = 'signature' and value ? 'png'");
  return Boolean(row);
}
