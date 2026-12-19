import type { Query, Row } from "./db.ts";
import { refuse } from "./input.ts";
import { SELLERS, rolesOf, type Role, type User } from "./rules.ts";

/** Everyone a sale can belong to. People who have left stay out of new sales. */
export const sellers = (q: Query, all = false) =>
  q(
    `select id, name, role, extra_roles, historical, active from ops.users
     where (role = any($1) or extra_roles && $1) and email not like '%@system.invalid' and ($2 or active) order by historical, lower(name)`,
    [SELLERS, all],
  );

/** The person a sale is being given to, or a refusal. */
export async function seller(q: Query, id: string): Promise<Row> {
  const [row] = await q("select * from ops.users where id::text = $1 and active and email not like '%@system.invalid'", [id]);
  if (!row || !rolesOf(row as User).some((r) => SELLERS.includes(r))) {
    return refuse("Choose who brought this sale: a marketer, marketing officer, marketing manager or director.");
  }
  return row;
}

/** Records made by the app itself when old sales are brought in. It can never log in. */
export async function systemUser(q: Query): Promise<Row> {
  const [row] = await q(
    `insert into ops.users (name, email, role, password_hash, active)
     values ('system:migration', 'migration@system.invalid', 'director', '-', false)
     on conflict (email) do update set active = false returning *`,
  );
  return row;
}

export const isSeller = (user: User) => rolesOf(user).some((r: Role) => SELLERS.includes(r));
