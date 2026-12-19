import type { Database } from "./db.ts";
import { isOffline } from "./offline.ts";
import { hashPassword } from "./passwords.ts";
import { ROLES, type Role } from "./rules.ts";

/**
 * Without a database, on your own computer only, the staff area is a test version
 * that anyone with this code can open. It must never hold real orders.
 */
export const TEST_CODE = "1234";
export const isTestMode = () => !process.env.ORDERS_DATABASE_URL && !process.env.VERCEL && !isOffline();
export const testEmail = (role: string) => `${role}@test.invalid`;

export async function addTestStaff(database: Database) {
  const hash = await hashPassword(TEST_CODE);
  for (const [i, role] of (Object.keys(ROLES) as Role[]).entries()) {
    await database.query(
      `insert into ops.users (id, name, email, role, password_hash) values ($1,$2,$3,$4,$5)
       on conflict (email) do update set password_hash = excluded.password_hash`,
      [`00000000-0000-4000-8000-00000000000${i + 1}`, "Test user", testEmail(role), role, hash],
    );
  }
}
