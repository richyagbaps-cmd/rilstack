import { db } from "../../../../../lib/db.ts";
import { PRESETS, asReport, behind, describe, facts, pivot, presetPivot, reach, readPivot } from "../../../../../lib/pivot.ts";
import { noteRead, requireUser } from "../../../../../lib/session.ts";
import { csv } from "../../../csv.ts";

// "1,234" is written as 1234, so that Excel can add it up.
const bare = (cell: string | number) => (typeof cell === "string" && /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cell) ? cell.replaceAll(",", "") : cell);

/** Any report on the Reports pages, for Excel. */
export async function GET(request: Request) {
  const user = await requireUser();
  const search = Object.fromEntries(new URL(request.url).searchParams);
  const [group, n] = (search.preset ?? "").split(".");
  const preset = Object.hasOwn(PRESETS, group) ? PRESETS[group][Number(n)] : undefined;
  const p = preset ? presetPivot(preset, readPivot(search, { kind: preset.pivot.kind })) : readPivot(search);
  if (!reach(user, p.kind)) return new Response("Not found", { status: 404 });
  const { kept } = await facts((await db()).query, user, p);
  if (search.details) {
    await noteRead(user, `Downloaded for Excel: what is behind a report, ${describe(p)}`);
    return csv("details", [["Date", "What", "Who", "Amount"], ...behind(kept).map((r) => [r.day, r.title, r.who, r.amount])]);
  }
  const title = preset?.name ?? "Report";
  await noteRead(user, `Downloaded for Excel: ${title}, ${describe(p)}`);
  const report = asReport(title, pivot(p, preset?.only ? kept.filter(preset.only) : kept));
  return csv(title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), [[`${title}, ${describe(p)}`], report.columns, ...report.rows, report.totals!].map((row) => row.map(bare)));
}
