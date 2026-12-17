// node scripts/staff.ts migrate                      create or update the tables
// node scripts/staff.ts add "Name" email director    create the first account
// node scripts/staff.ts reset email                  new password and phone, for a locked-out director
// Needs ORDERS_DATABASE_URL.
import { randomBytes } from "node:crypto";
import { openPostgres, schema } from "../src/lib/db.ts";
import { record } from "../src/lib/guard.ts";
import { hashPassword } from "../src/lib/passwords.ts";
import { ROLES } from "../src/lib/rules.ts";

const [command, name, email, role] = process.argv.slice(2);
const url = process.env.ORDERS_DATABASE_URL;
if (!url) throw new Error("Set ORDERS_DATABASE_URL first.");
const database = await openPostgres(url);

const password = randomBytes(12).toString("base64url");

if (command === "migrate") {
  await database.exec(schema());
  console.log("Tables are up to date.");
} else if (command === "add" && name && email && Object.hasOwn(ROLES, role ?? "")) {
  const added = await database.query(
    `insert into ops.users (name, email, role, password_hash, must_change) values ($1,$2,$3,$4,true)
     on conflict (email) do nothing returning id`,
    [name, email.toLowerCase(), role, await hashPassword(password)],
  );
  console.log(
    added.length
      ? `Account for ${email}. Temporary password: ${password}`
      : `${email} already has an account. Nothing was changed.`,
  );
} else if (command === "reset" && name) {
  const [user] = await database.query(
    `update ops.users set password_hash = $2, must_change = true, totp_secret = null,
       recovery_hashes = '{}', failed_attempts = 0, locked_until = null
     where email = $1 returning id`,
    [name.toLowerCase(), await hashPassword(password)],
  );
  if (user) {
    await database.query("delete from ops.sessions where user_id = $1", [user.id]);
    await record(database, "Password and phone codes reset from the office computer.", "command line", user.id);
  }
  console.log(user ? `Account for ${name}. Temporary password: ${password}` : `No account for ${name}.`);
} else {
  console.log("Usage: migrate | add <name> <email> <role> | reset <email>\nRoles:", Object.keys(ROLES).join(", "));
}
process.exit(0);
