import { strToU8, zipSync } from "fflate";
import { takeCopy } from "../../../lib/copy.ts";
import { db } from "../../../lib/db.ts";
import { record } from "../../../lib/guard.ts";
import { has } from "../../../lib/rules.ts";
import { requireUser, visitorIp } from "../../../lib/session.ts";

// Never in an export: anything that could be used to log in.
const SECRET_TABLES = ["password_history"];
const SECRET_FIELDS = ["password_hash", "totp_secret", "recovery_hashes", "totp_step"];

const cell = (value: unknown) => {
  const text = value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  // A leading = + - @ would run as a formula in a spreadsheet.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** The director's copy of every record, as one JSON file or a zip of spreadsheets. */
export async function GET(request: Request) {
  const user = await requireUser();
  if (!has(user, "director")) return new Response("Not found", { status: 404 });
  const database = await db();
  const copy = await database.tx(async (q) => {
    await q("set transaction isolation level repeatable read, read only");
    return takeCopy(q);
  });
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const [name, rows] of Object.entries(copy.tables)) {
    if (SECRET_TABLES.includes(name)) continue;
    tables[name] = rows.map((r) => {
      const row = JSON.parse(r) as Record<string, unknown>;
      for (const f of SECRET_FIELDS) delete row[f];
      return row;
    });
  }
  const csv = new URL(request.url).searchParams.get("format") === "csv";
  await record(database, `Downloaded a full copy of the records (${csv ? "spreadsheets" : "JSON"}).`, await visitorIp(), user.id, "read");
  const day = copy.saved_at.slice(0, 10);
  if (!csv) {
    return new Response(JSON.stringify({ saved_at: copy.saved_at, tables }, null, 1), {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="rick-records-${day}.json"`, "Cache-Control": "no-store" },
    });
  }
  const files: Record<string, Uint8Array> = {};
  for (const [name, rows] of Object.entries(tables)) {
    const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    const lines = [columns.join(","), ...rows.map((r) => columns.map((c) => cell(r[c])).join(","))];
    files[`${name}.csv`] = strToU8("\ufeff" + lines.join("\r\n"));
  }
  return new Response(new Uint8Array(zipSync(files)), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="rick-records-${day}.zip"`, "Cache-Control": "no-store" },
  });
}
