import type { Query, Row } from "./db.ts";
import { refuse, text, type Input } from "./input.ts";
import { ROLES, SELLERS, rolesOf, type Role, type User } from "./rules.ts";

/**
 * Everyone a sale can belong to: every member of staff, and people outside the company who have brought a customer
 * before. People who have left stay out of new sales.
 */
export const sellers = (q: Query, all = false) =>
  q(
    `select id, name, role, extra_roles, historical, active, referrer, referrer_phone from ops.users
     where email not like '%@system.invalid' and ($1 or active or referrer) order by referrer, historical, lower(name)`,
    [all],
  );

/**
 * The person a sale is being given to, or a refusal. "outside" means someone who is not staff: they are found by
 * phone, or added, from the referrer name and phone on the form.
 */
export async function seller(q: Query, id: string, input: Input = {}): Promise<Row> {
  if (id === "outside") {
    const name = text(input, "referrer_name", "The name of the person who brought the customer", 120);
    const phone = text(input, "referrer_phone", "Their phone number", 40).replace(/[^\d+]/g, "");
    if (phone.replace(/\D/g, "").length < 7) refuse("Enter a valid phone number for the person who brought the customer.");
    const [known] = await q("select * from ops.users where referrer and referrer_phone = $1", [phone]);
    if (known) return known;
    const [added] = await q(
      `insert into ops.users (name, email, role, password_hash, active, referrer, referrer_phone)
       values ($1, gen_random_uuid()::text || '@referrer.invalid', 'field_marketer', '-', false, true, $2) returning *`,
      [name, phone],
    );
    return added;
  }
  const [row] = await q("select * from ops.users where id::text = $1 and (active or referrer) and email not like '%@system.invalid'", [id]);
  if (!row) return refuse("Choose who brought this sale.");
  return row;
}

/** How a seller is described next to their name. */
export const sellerKind = (p: Row) => (p.referrer ? "outside the company" : ROLES[p.role as Role].toLowerCase());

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
