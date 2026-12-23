import type { Database, Query, Row } from "./db.ts";
import { optional, refuse, text, type Input } from "./input.ts";
import { covers, has, kiloPrice, parseNaira, seesPrices, type User } from "./rules.ts";
import { owed } from "./stock.ts";

const naira2 = (kobo: number) => (kobo / 100).toFixed(2);
export const AVAILABILITY = { in_stock: "In stock", low: "Low stock", out: "Out of stock" } as const;
export type Availability = keyof typeof AVAILABILITY;

export const setsPrices = (user: User) => has(user, "warehouse", "marketing_manager", "director");

/** The warehouse keeps stock up to date, the accountant keeps costs, the director can change everything. */
export async function saveProduct(database: Database, user: User, input: Input): Promise<string> {
  const [stock, listing, cost, pricing] = [has(user, "warehouse", "director"), has(user, "director"), covers(user, "accountant"), setsPrices(user)];
  if (!stock && !cost && !pricing) refuse("Your role cannot change products.");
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
      if (input.low_at !== undefined) {
        const low = input.low_at.trim();
        if (low && !(Number(low) >= 0 && Number(low) < 1e9)) refuse("Enter the low-stock level as a number, such as 20.");
        next.low_at = low || null;
      }
      if (input.sku !== undefined) {
        const sku = input.sku.trim().toUpperCase();
        if (sku && !/^[A-Z0-9][A-Z0-9-]{0,29}$/.test(sku)) refuse("A product code uses letters, numbers and dashes, such as FISH-MAC-20.");
        if (sku && (await q("select 1 from ops.products where lower(sku) = lower($1) and id <> $2", [sku, old.id])).length) {
          refuse("Another product already has that code.");
        }
        next.sku = sku || null;
      }
    }
    if (listing) {
      next.description = optional(input, "description", 500);
      next.unit = optional(input, "unit", 30);
      next.public_visible = input.public_visible === "on";
      next.active = input.active === "on";
      next.category = optional(input, "category", 60);
      next.vat = input.vat === "on";
    }
    if (pricing && input.price !== undefined) {
      next.price_kobo = input.price.trim() ? parseNaira(input.price) || refuse("Enter a valid price.") : null;
      const kilos = input.unit_kg?.trim();
      if (kilos && !(Number(kilos) > 0 && Number(kilos) < 100_000)) refuse("Enter the kilos in one unit, such as 10.");
      next.unit_kg = kilos || null;
      if (next.price_kobo && !next.unit) refuse("Enter the unit this price is for, such as carton.");
    }
    if (cost && input.cost !== undefined) {
      next.cost_kobo = input.cost?.trim() ? parseNaira(input.cost) || refuse("Enter a valid cost.") : null;
    }
    await q(
      `update ops.products set availability = $2, internal_quantity = $3, description = $4, unit = $5,
         public_visible = $6, active = $7, cost_kobo = $8, price_kobo = $9, unit_kg = $10, category = $11,
         low_at = $12, sku = $13, vat = $14 where id = $1`,
      [old.id, next.availability, next.internal_quantity, next.description, next.unit, next.public_visible, next.active, next.cost_kobo, next.price_kobo, next.unit_kg, next.category,
        next.low_at, next.sku, next.vat],
    );
    if (String(next.price_kobo ?? "") !== String(old.price_kobo ?? "")) {
      await q("insert into ops.price_history (product_id, old_kobo, new_kobo, changed_by) values ($1,$2,$3,$4)", [old.id, old.price_kobo, next.price_kobo, user.id]);
    }
    const changed = Object.keys(next).filter((key) => String(next[key]) !== String(old[key]));
    return `Changed ${old.name}: ${changed.map((k) => `${k.replace("_kobo", "").replaceAll("_", " ")} from "${old[k] ?? ""}" to "${next[k] ?? ""}"`).join(", ") || "nothing"}`;
  });
}

/** Products as this person may see them: costs only for those who see finance. */
export async function listProducts(q: Query, user: User): Promise<Row[]> {
  const rows = await q(
    `select p.*, exists (select 1 from ops.stock_moves m where m.product_id = p.id and m.order_id is null) as counted
     from ops.products p where p.deleted_at is null order by p.active desc, lower(p.name)`,
  );
  const cost = has(user, "accountant", "director");
  const inside = cost || has(user, "warehouse", "marketing_manager");
  return rows.map(({ image: _picture, ...r }) => ({
    ...r,
    cost_kobo: cost ? r.cost_kobo : null,
    internal_quantity: inside ? r.internal_quantity : "",
    stock: inside && r.counted ? r.stock : null,
    price_kobo: r.public_visible || seesPrices(user) || setsPrices(user) ? r.price_kobo : null,
  }));
}

/** Prices are in naira, ready to put in a price box. */
export type Choice = { name: string; unit: string; stock: string; price?: string; kiloPrice?: string; kg?: number | null; free?: number | null };
/** For picking products while typing an order. */
export async function productChoices(q: Query, prices = false, except?: string): Promise<Choice[]> {
  const rows = await q("select name, unit, availability, price_kobo, unit_kg from ops.products where active and deleted_at is null order by lower(name)");
  const free = await freeToSell(q, except);
  return rows.map((r) => ({ name: r.name, unit: r.unit, kg: r.unit_kg ? Number(r.unit_kg) : null, stock: AVAILABILITY[r.availability as Availability],
    free: free[r.name.toLowerCase()] ?? null,
    ...(prices && r.price_kobo && {
      price: naira2(Number(r.price_kobo)),
      ...(r.unit_kg && { kiloPrice: naira2(kiloPrice(Number(r.price_kobo), Number(r.unit_kg))) }),
    }),
  }));
}

/**
 * What can still be sold of each counted product: what is in the store less what is sold and not yet supplied.
 * Leaves out the order being edited, so its own goods are not counted twice. Uncounted products are missing.
 */
export async function freeToSell(q: Query, except?: string): Promise<Record<string, number>> {
  const held = await owed(q, except);
  const rows = await q(
    "select p.name, p.stock from ops.products p where p.active and p.deleted_at is null and exists (select 1 from ops.stock_moves m where m.product_id = p.id and m.order_id is null)",
  );
  return Object.fromEntries(rows.map((r) => [r.name.toLowerCase(), Number(r.stock) - (held.get(r.name.trim().toLowerCase()) ?? 0)]));
}

// ---------- the public website ----------

export type Site = {
  intro: string;
  about: string;
  hotlines: string[];
  /** The WhatsApp number customers chat on. */
  whatsapp: string;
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
    whatsapp: optional(input, "whatsapp", 40),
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
  if (site.whatsapp && !/^[+\d][\d\s()-]{6,}$/.test(site.whatsapp)) refuse("Enter the WhatsApp number in digits, like +234 811 688 3025.");
  await database.query(
    "insert into ops.settings (key, value) values ('site', $1::jsonb) on conflict (key) do update set value = excluded.value",
    [JSON.stringify(site)],
  );
  return "Changed the website content";
}

/** Products in the recycle bin, kept 30 days. */
export const binnedProducts = (q: Query) =>
  q("select id, name, deleted_at, deleted_at > now() - interval '30 days' as restorable from ops.products where deleted_at is not null order by deleted_at desc");

/** Who changed a product's price and when. */
export const priceHistory = (q: Query, productId: string) =>
  q(
    `select h.old_kobo, h.new_kobo, h.changed_at, coalesce(u.name, 'System') as who from ops.price_history h
     left join ops.users u on u.id = h.changed_by where h.product_id::text = $1 order by h.id desc limit 20`,
    [productId],
  );
