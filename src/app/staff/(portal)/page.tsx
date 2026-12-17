import type { CSSProperties } from "react";
import Link from "next/link";
import { DirectorTop, TeamWork } from "../dashboard.tsx";
import { OrderList } from "../order-list.tsx";
import { db } from "../../../lib/db.ts";
import { DOCS, has } from "../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../lib/session.ts";
import { isMine, listOrders, nextFor } from "../../../lib/workflow.ts";
import { Sticker, type Character } from "../../stickers.tsx";

export default async function Queue({ searchParams }: { searchParams: Promise<{ gate?: string; who?: string }> }) {
  const user = await requireUser();
  const { gate, who } = await searchParams;
  const database = await db();
  const orders = await listOrders(database, user);
  const director = has(user, "director");
  if (director) await noteRead(user, "Opened the dashboard");
  const mine = orders.filter((o) => isMine(user, o));
  const shown = gate ? mine.filter((o) => o.doc_kind === gate) : mine;
  const others = orders.filter((o) => nextFor(o) && !mine.includes(o));
  const ended = orders.filter((o) => !nextFor(o));
  const closed = ended.slice(0, 20);
  const signs = has(user, "director") || user.signs;
  const cast: Character[] = mine.length ? ["sack", "tomato", "corn"] : ["plantain", "onion", "pepper"];
  return (
    <div className="space-y-10">
      <section className={`scene grid items-end gap-x-6 overflow-hidden rounded-[2.5rem] sm:grid-cols-[1.4fr_1fr] ${mine.length ? "bg-maize" : "bg-mint"}`}>
        <div className="p-7 pb-3 sm:pb-9 md:p-9">
          <h1 className="font-fat text-4xl leading-none md:text-5xl">
            {mine.length === 0 ? "All clear" : mine.length === 1 ? "1 order needs you" : `${mine.length} orders need you`}
          </h1>
          <p className="mt-4 text-lg">
            {mine.length > 1 ? "The one that has waited longest is first." : mine.length ? "Open it to see what to do." : "Nothing needs your attention right now."}
            {others.length > 0 && ` ${others.length === 1 ? "1 other is" : `${others.length} others are`} moving with the team.`}
          </p>
        </div>
        <div className="flex items-end justify-center px-5 pb-3 pt-6">
          {cast.map((name, i) => (
            <div key={name} className="hop w-[30%] sm:w-[36%]" style={{ "--n": i } as CSSProperties}>
              <Sticker name={name} />
            </div>
          ))}
        </div>
      </section>

      {mine.length > 0 && (
        <section>
          <h2 className="heading">Waiting on you</h2>
          {signs && (
            <nav className="mt-4 flex flex-wrap gap-2" aria-label="Type of document">
              {[["", "All"], ...Object.entries(DOCS).map(([kind, name]) => [kind, `${name}s`])].map(([kind, name]) => {
                const count = kind ? mine.filter((o) => o.doc_kind === kind).length : mine.length;
                return (
                  <Link
                    key={kind}
                    href={kind ? `/staff?gate=${kind}` : "/staff"}
                    aria-current={(gate ?? "") === kind ? "page" : undefined}
                    className="chip"
                  >
                    {name} ({count})
                  </Link>
                );
              })}
            </nav>
          )}
          <OrderList orders={shown} mine empty="Nothing here." />
        </section>
      )}
      {director ? (
        <>
          {others.length > 0 && <TeamWork orders={others} who={who} gate={gate} />}
          <DirectorTop query={database.query} />
        </>
      ) : (
        <section>
          <h2 className="heading">In progress with others ({others.length})</h2>
          <OrderList orders={others} empty="No other open orders." />
        </section>
      )}
      {closed.length > 0 && (
        <section>
          <h2 className="heading">Recently closed</h2>
          <OrderList orders={closed} empty="" />
        </section>
      )}
    </div>
  );
}
