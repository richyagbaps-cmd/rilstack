import Link from "next/link";
import { DirectorTop, TeamWork } from "../dashboard.tsx";
import { OrderList } from "../order-list.tsx";
import { db } from "../../../lib/db.ts";
import { DOCS, has } from "../../../lib/rules.ts";
import { noteRead, requireUser } from "../../../lib/session.ts";
import { isMine, listOrders, nextFor } from "../../../lib/workflow.ts";
import { pushKey } from "../../../lib/push.ts";
import { DeviceSetup } from "../device-setup.tsx";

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
  return (
    <div className="space-y-10">
      <header>
        <p className="text-sm font-semibold text-accent">
          {greeting()}, {user.name.split(" ")[0]} · {new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Lagos" }).format(new Date())}
        </p>
        <h1 className="title mt-1">
          {mine.length === 0 ? "Nothing is waiting on you" : mine.length === 1 ? "1 order needs you" : `${mine.length} orders need you`}
        </h1>
        <p className="soft mt-1">
          {mine.length > 1 ? "The one that has waited longest is first." : mine.length ? "Open it to see what to do." : "New work will show here."}
          {others.length > 0 && ` ${others.length === 1 ? "1 other is" : `${others.length} others are`} moving with the team.`}
        </p>
      </header>

      <DeviceSetup publicKey={pushKey()} />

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
          <DirectorTop query={database.query} />
          {others.length > 0 && <TeamWork orders={others} who={who} gate={gate} />}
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

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Lagos" }).format(new Date()));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}
