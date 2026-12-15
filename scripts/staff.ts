// node scripts/staff.ts migrate                      create or update the tables
// node scripts/staff.ts add "Name" email director    create the first account
// node scripts/staff.ts demo                         local test accounts, one per role
// Uses ORDERS_DATABASE_URL, or the local test database when it is not set.
import { randomBytes } from "node:crypto";
import path from "node:path";
import { openLocal, openPostgres, schema } from "../src/lib/db.ts";
import { hashPassword } from "../src/lib/passwords.ts";
import { ROLES } from "../src/lib/rules.ts";

const [command, name, email, role] = process.argv.slice(2);
const url = process.env.ORDERS_DATABASE_URL;
const database = url
  ? await openPostgres(url)
  : await openLocal(path.join(process.cwd(), ".data", "orders"));

const add = async (n: string, e: string, r: string, password: string) =>
  database.query(
    "insert into ops.users (name, email, role, password_hash) values ($1,$2,$3,$4) on conflict (email) do nothing",
    [n, e.toLowerCase(), r, await hashPassword(password)],
  );

if (command === "migrate") {
  await database.exec(schema());
  console.log("Tables are up to date.");
} else if (command === "add" && name && email && Object.hasOwn(ROLES, role ?? "")) {
  const password = randomBytes(9).toString("base64url");
  await add(name, email, role, password);
  console.log(`Account for ${email}. Temporary password: ${password}`);
} else if (command === "demo") {
  if (url) throw new Error("Demo accounts are only for the local test database.");
  for (const [r, label] of Object.entries(ROLES)) {
    await add(`Test ${label}`, `${r.split("_").at(-1)}@demo.test`, r, "demo-password");
  }
  console.log((await database.query("select email, role from ops.users")).map((u) => `${u.email}  ${u.role}`).join("\n"));
  console.log("Password for all of them: demo-password");
} else {
  console.log("Usage: migrate | add <name> <email> <role> | demo\nRoles:", Object.keys(ROLES).join(", "));
}
process.exit(0);
