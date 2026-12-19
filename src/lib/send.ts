import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Copy } from "./copy.ts";
import type { Database } from "./db.ts";
import { refuse } from "./input.ts";
import { offlineFolder } from "./offline.ts";
import { parcel, settle, type Outcome } from "./sync.ts";

let busy = false;

/**
 * Sends what was done offline and brings back a fresh copy. The live address is only ever held by the
 * short-lived program started here, never by the app that is open all day.
 */
export async function sendAndUpdate(local: Database, minutes = 4): Promise<Outcome[]> {
  if (busy) refuse("It is already being sent. Please wait.");
  busy = true;
  const folder = path.join(offlineFolder()!, "sending");
  const [from, to] = [path.join(folder, "out.json"), path.join(folder, "in.json")];
  try {
    const sent = await parcel(local.query);
    mkdirSync(folder, { recursive: true });
    rmSync(to, { force: true });
    writeFileSync(from, JSON.stringify(sent));
    const script = ["scripts/offline-live.ts", from, to];
    const [command, args] = process.env.ORDERS_DATABASE_URL
      ? ["node", script]
      : ["cmd", ["/c", "vercel.cmd", "env", "run", "-e", "production", "--", "node", ...script]];
    let problem = "";
    const code = await new Promise<number | null>((done) => {
      const child = spawn(command, args, { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
      child.stderr!.on("data", (data) => (problem = (problem + data).slice(-2000)));
      const limit = setTimeout(() => child.kill(), minutes * 60_000);
      child.on("error", () => done(1));
      child.on("exit", (exit) => {
        clearTimeout(limit);
        done(exit);
      });
    });
    if (code !== 0) {
      appendFileSync(path.join(offlineFolder()!, "problems.txt"), `${new Date().toISOString()} ${problem.replace(/postgres\S+/g, "(address hidden)")}\n`);
      refuse("The live books could not be reached. Nothing is lost: your work is still saved here. Check the internet and try again.");
    }
    const { outcomes, copy } = JSON.parse(readFileSync(to, "utf8")) as { outcomes: Outcome[]; copy: Copy };
    await settle(local, copy, sent.groups, outcomes);
    return outcomes;
  } finally {
    busy = false;
    rmSync(folder, { recursive: true, force: true });
  }
}
