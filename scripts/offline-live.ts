// node scripts/offline-live.ts <in> <out>
// Takes work done offline to the live books and brings back a fresh copy. Started by Rick Books.
// Needs ORDERS_DATABASE_URL.
import { readFileSync, writeFileSync } from "node:fs";
import { openPostgres } from "../src/lib/db.ts";
import { copyLive, deliver, type Parcel } from "../src/lib/sync.ts";

const [from, to] = process.argv.slice(2);
try {
  const parcel = JSON.parse(readFileSync(from, "utf8")) as Parcel;
  const live = await openPostgres(process.env.ORDERS_DATABASE_URL!);
  const outcomes = await deliver(live, parcel);
  writeFileSync(to, JSON.stringify({ outcomes, copy: await copyLive(live) }));
  process.exit(0);
} catch (error) {
  // Never the connection address, which some errors carry.
  console.error((error as Error).message.replace(/postgres\S+/g, "(address hidden)"));
  process.exit(1);
}
