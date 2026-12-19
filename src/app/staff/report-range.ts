import { REPORTS } from "../../lib/finance.ts";
import { isDate } from "../../lib/input.ts";
import { today } from "../../lib/rules.ts";

/** The report and dates in an address, this year so far when none are given. */
export function chosenReport(search: { name?: string | null; from?: string | null; to?: string | null; who?: string | null }) {
  const name = search.name && Object.hasOwn(REPORTS, search.name) ? search.name : "profit-loss";
  const from = isDate(search.from ?? "") ? search.from! : `${today().slice(0, 4)}-01-01`;
  const to = isDate(search.to ?? "") ? search.to! : today();
  return { name, from, to, who: search.who || undefined };
}
