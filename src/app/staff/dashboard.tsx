import Link from "next/link";
import type { Query, Row } from "../../lib/db.ts";
import { overview } from "../../lib/finance.ts";
import { ROLES, naira, type Role } from "../../lib/rules.ts";
import { nextFor } from "../../lib/workflow.ts";
import { Sticker, type Character } from "../stickers.tsx";
import { OrderList } from "./order-list.tsx";

const JOBS: [string, string, Character][] = [
  ["New order", "/staff/orders/new", "sack"],
  ["Record a bill", "/staff/finance/bills?add=1", "can"],
  ["Post to the books", "/staff/finance/journal?add=1", "nut"],
  ["Add a bank statement", "/staff/finance/bank?add=1", "plantain"],
  ["Add a product", "/staff/products#add", "corn"],
  ["Add staff", "/staff/team#add", "tomato"],
  ["See sales and reports", "/staff/reports", "onion"],
  ["Pay commission", "/staff/commission", "pepper"],
  ["Bring in old records", "/staff/finance/import", "bottle"],
  ["Change the website", "/staff/site", "sun"],
];
const SHOWN = ["Cash and bank", "Customers owe", "Sales today", "Net profit this month"];
const TILES = ["bg-maize", "bg-pink", "bg-sky", "bg-mint"];

/** The director's shortcuts and money at a glance. */
export async function DirectorTop({ query }: { query: Query }) {
  const { cards, alerts } = await overview(query);
  return (
    <>
      <section>
        <h2 className="heading">What do you want to do?</h2>
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {JOBS.map(([label, href, character]) => (
            <li key={href}>
              <Link href={href} className="scene flex h-full items-center gap-3 rounded-3xl bg-white p-3 font-bold leading-tight transition-transform duration-200 hover:-translate-y-1 active:scale-95 sm:flex-col sm:p-4 sm:text-center">
                <span className="hop block w-12 shrink-0 sm:w-20">
                  <Sticker name={character} />
                </span>
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="heading">Money</h2>
          <Link href="/staff/finance" className="chip">
            Open finance
          </Link>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {cards.filter(([label]) => SHOWN.includes(label)).map(([label, value, href], i) => (
            <div key={label} className={`rounded-3xl p-4 sm:p-5 ${TILES[i]}`}>
              <dt className="font-medium">{label}</dt>
              <dd className="mt-2 break-words text-lg font-bold tabular-nums sm:text-xl">
                <Link className="hover:underline" href={href}>
                  {typeof value === "number" ? naira(value) : value}
                </Link>
              </dd>
            </div>
          ))}
        </dl>
        {alerts.length > 0 && (
          <ul className="mt-4 space-y-1 rounded-3xl bg-[#ffeab0] p-5">
            {alerts.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/** Every open order that is on someone else's desk. The director can open any of them and do the step. */
export function TeamWork({ orders, who, gate }: { orders: Row[]; who?: string; gate?: string }) {
  const roles = [...new Set(orders.map((o) => nextFor(o)!.role))] as Role[];
  const shown = who ? orders.filter((o) => nextFor(o)!.role === who) : orders;
  const link = (role?: string) => {
    const query = new URLSearchParams({ ...(gate && { gate }), ...(role && { who: role }) }).toString();
    return `/staff${query && `?${query}`}#team`;
  };
  return (
    <section id="team" className="scroll-mt-6">
      <h2 className="heading">With the team ({orders.length})</h2>
      <p className="soft mt-1">You can open any of these and do the step yourself.</p>
      {roles.length > 1 && (
        <nav className="mt-4 flex flex-wrap gap-2" aria-label="Whose step it is">
          <Link href={link()} aria-current={who ? undefined : "page"} className="chip">
            Everyone ({orders.length})
          </Link>
          {roles.map((role) => (
            <Link key={role} href={link(role)} aria-current={who === role ? "page" : undefined} className="chip">
              {ROLES[role]} ({orders.filter((o) => nextFor(o)!.role === role).length})
            </Link>
          ))}
        </nav>
      )}
      <OrderList orders={shown} team empty="No other open orders." />
    </section>
  );
}
