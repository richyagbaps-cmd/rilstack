// node scripts/staff.ts migrate                      create or update the tables
// node scripts/staff.ts add "Name" email director    create the first account
// Needs ORDERS_DATABASE_URL.
import { randomBytes } from "node:crypto";
import { openPostgres, schema } from "../src/lib/db.ts";
import { hashPassword } from "../src/lib/passwords.ts";
import { ROLES } from "../src/lib/rules.ts";

const [command, name, email, role] = process.argv.slice(2);
const url = process.env.ORDERS_DATABASE_URL;
if (!url) throw new Error("Set ORDERS_DATABASE_URL first.");
const database = await openPostgres(url);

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
} else {
  console.log("Usage: migrate | add <name> <email> <role>\nRoles:", Object.keys(ROLES).join(", "));
}
process.exit(0);
