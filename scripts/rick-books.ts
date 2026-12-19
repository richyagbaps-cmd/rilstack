// Rick Books: the staff app on this computer, with its own copy of the books and its own AI.
// Started by the "Rick Books" icon on the desktop. Closing its window closes everything.
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { openOffline } from "../src/lib/db.ts";
import { Refused } from "../src/lib/input.ts";
import { offlineStatus } from "../src/lib/offline.ts";
import { sendAndUpdate } from "../src/lib/send.ts";

const folder = (process.env.RICK_OFFLINE ??= path.join(os.homedir(), "RickBooks"));
const PORT = Number(process.env.RICK_PORT ?? 3210);
const AI_PORT = PORT + 1;
const HOME = `http://localhost:${PORT}/staff/finance/assistant`;
const show = () => process.env.RICK_QUIET || spawn("cmd", ["/c", "start", "", HOME], { windowsHide: true });
const answers = (url: string) => fetch(url, { signal: AbortSignal.timeout(1500), redirect: "manual" }).then(() => true, () => false);

if (await answers(`http://127.0.0.1:${PORT}/staff/login`)) {
  console.log("Rick Books is already open.");
  show();
  process.exit(0);
}
console.log("Opening Rick Books. Keep this window open while you work.\n");
mkdirSync(folder, { recursive: true });

// A copy of the whole folder before anything is touched, for the last 7 days it was used.
const [books, copies] = [path.join(folder, "books"), path.join(folder, "books-copies")];
if (existsSync(books)) {
  const today = path.join(copies, new Date().toISOString().slice(0, 10));
  if (!existsSync(today)) {
    rmSync(`${today}.part`, { recursive: true, force: true });
    cpSync(books, `${today}.part`, { recursive: true });
    renameSync(`${today}.part`, today);
  }
  for (const old of readdirSync(copies).sort().slice(0, -7)) rmSync(path.join(copies, old), { recursive: true, force: true });
}

const database = await openOffline(folder);
const { waiting, copied } = await offlineStatus(database.query);
if (waiting) console.log(`${waiting} changes have not been sent to the live books yet.`);
else {
  console.log("Looking for the latest books. This is skipped when there is no internet.");
  try {
    await sendAndUpdate(database, copied ? 1 : 4);
    console.log("This copy is up to date.");
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    if (!copied) {
      console.log("\nThe first time needs the internet, to copy your books to this computer. Connect and open it again.");
      await new Promise((r) => setTimeout(r, 20_000));
      process.exit(1);
    }
    console.log("No connection, so this is the copy from last time.");
  }
}
// Only one program at a time may have the books open.
await database.close!();

const running: ChildProcess[] = [];
const stop = () => {
  for (const child of running) child.kill();
  process.exit(0);
};
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, stop);

const env: NodeJS.ProcessEnv = { ...process.env, RICK_OFFLINE: folder, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" };
const ai = process.env.RICK_AI ?? path.join(os.homedir(), "RickBooks", "ai");
const [engine, model] = [path.join(ai, "engine", "llama-server.exe"), path.join(ai, "model.gguf")];
if (existsSync(engine) && existsSync(model)) {
  env.RICK_AI_URL = `http://127.0.0.1:${AI_PORT}`;
  env.RICK_AI_KEY = randomBytes(24).toString("hex");
  running.push(
    spawn(
      engine,
      ["-m", model, "--host", "127.0.0.1", "--port", String(AI_PORT), "-c", "4096", "-np", "1", "--jinja", "--offline", "--no-webui"],
      { stdio: "ignore", windowsHide: true, env: { ...process.env, LLAMA_API_KEY: env.RICK_AI_KEY } },
    ),
  );
} else console.log("The AI is not installed, so it opens without the assistant's guesses.");

const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(PORT)], {
  stdio: ["ignore", "ignore", "inherit"], env,
});
running.push(app);
app.on("exit", stop);
for (let i = 0; i < 120 && !(await answers(`http://127.0.0.1:${PORT}/staff/login`)); i++) await new Promise((r) => setTimeout(r, 500));
console.log(`\nReady at ${HOME}`);
show();
