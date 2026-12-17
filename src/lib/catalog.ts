import type { Database, Query, Row } from "./db.ts";
import { optional, refuse, text, type Input } from "./input.ts";
import { has, parseNaira, type User } from "./rules.ts";

export const AVAILABILITY = { in_stock: "In stock", low: "Low stock", out: "Out of stock" } as const;
export type Availability = keyof typeof AVAILABILITY;

/** The warehouse keeps stock up to date, the director keeps the listing, the accountant keeps costs. */
export async function saveProduct(database: Database, user: User, input: Input): Promise<string> {
  const [stock, listing, cost] = [has(user, "warehouse", "director"), has(user, "director"), has(user, "accountant")];
  if (!stock && !cost) refuse("Your role cannot change products.");
  return database.tx(async (q) => {
    if (!input.product_id) {
      if (!stock) refuse("Your role cannot add products.");
      const name = text(input, "name", "Name", 100);
      if ((await q("select 1 from ops.products where lower(name) = lower($1)", [name])).length) {
        refuse("There is already a product with that name.");
      }
      await q("insert into ops.products (name, unit) values ($1,$2)", [name, optional(input, "unit", 30)]);
      return `Added the product ${name}`;
    }
    const [old] = await q("select * from ops.products where id::text = $1 for update", [input.product_id]);
    if (!old) refuse("That product was not found.");
    const next = { ...old };
    if (stock) {
      if (!Object.hasOwn(AVAILABILITY, input.availability ?? "")) refuse("Choose the availability.");
      next.availability = input.availability;
      next.internal_quantity = optional(input, "internal_quantity", 50);
    }
    if (listing) {
      next.description = optional(input, "description", 500);
      next.unit = optional(input, "unit", 30);
      next.public_visible = input.public_visible === "on";
      next.active = input.active === "on";
    }
    if (cost) {
      next.cost_kobo = input.cost?.trim() ? parseNaira(input.cost) || refuse("Enter a valid cost.") : null;
    }
    await q(
      `update ops.products set availability = $2, internal_quantity = $3, description = $4, unit = $5,
         public_visible = $6, active = $7, cost_kobo = $8 where id = $1`,
      [old.id, next.availability, next.internal_quantity, next.description, next.unit, next.public_visible, next.active, next.cost_kobo],
    );
    const changed = Object.keys(next).filter((key) => String(next[key]) !== String(old[key]));
    return `Changed ${old.name}: ${changed.map((k) => `${k.replace("_kobo", "").replaceAll("_", " ")} from "${old[k] ?? ""}" to "${next[k] ?? ""}"`).join(", ") || "nothing"}`;
  });
}

/** Products as this person may see them: costs only for those who see finance. */
export async function listProducts(q: Query, user: User): Promise<Row[]> {
  const rows = await q("select * from ops.products order by active desc, lower(name)");
  const cost = has(user, "accountant", "director");
  const inside = cost || has(user, "warehouse", "marketing_manager");
  return rows.map((r) => ({
    ...r,
    cost_kobo: cost ? r.cost_kobo : null,
    internal_quantity: inside ? r.internal_quantity : "",
  }));
}

export type Choice = { name: string; unit: string; stock: string };
/** For picking products while typing an order. */
export async function productChoices(q: Query): Promise<Choice[]> {
  const rows = await q("select name, unit, availability from ops.products where active order by lower(name)");
  return rows.map((r) => ({ name: r.name, unit: r.unit, stock: AVAILABILITY[r.availability as Availability] }));
}

// ---------- the public website ----------

export type Site = {
  intro: string;
  about: string;
  hotlines: string[];
  hours: string;
  address: string;
  email: string;
  services: { title: string; text: string }[];
};

const lines = (value: string) => value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

export async function saveSite(database: Database, user: User, input: Input): Promise<string> {
  if (!has(user, "director")) refuse("Only the director can change the website.");
  const site: Site = {
    intro: text(input, "intro", "The introduction", 500),
    about: text(input, "about", "About the company", 5000),
    hotlines: lines(text(input, "hotlines", "At least one phone number", 300)),
    hours: optional(input, "hours", 300),
    address: text(input, "address", "The address"),
    email: text(input, "email", "The email address", 200),
    services: lines(text(input, "services", "At least one service", 5000)).map((line) => {
      const [title, ...rest] = line.split(":");
      return { title: title.trim(), text: rest.join(":").trim() };
    }),
  };
  if (!/^\S+@\S+\.\S+$/.test(site.email)) refuse("Enter a valid email address.");
  if (site.hotlines.some((h) => !/^[+\d][\d\s()-]{6,}$/.test(h))) refuse("Put one phone number on each line.");
  await database.query(
    "insert into ops.settings (key, value) values ('site', $1::jsonb) on conflict (key) do update set value = excluded.value",
    [JSON.stringify(site)],
  );
  return "Changed the website content";
}
