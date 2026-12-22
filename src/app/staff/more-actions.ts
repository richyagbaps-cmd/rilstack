"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { lookAlikes, seesCustomers } from "../../lib/customers.ts";
import { db } from "../../lib/db.ts";
import { finance } from "../../lib/finance.ts";
import { record } from "../../lib/guard.ts";
import { Refused } from "../../lib/input.ts";
import { sendMail, mailReady } from "../../lib/mail.ts";
import { runMore } from "../../lib/more.ts";
import { hashPassword, passwordProblem, reused, storePassword } from "../../lib/passwords.ts";
import { has } from "../../lib/rules.ts";
import { endSessions, requireUser, visitorAgent, visitorIp } from "../../lib/session.ts";
import { act, createOrder, type Input } from "../../lib/workflow.ts";
import type { Result } from "./actions.ts";

function read(form: FormData): Input {
  const input: Input = {};
  for (const [key, value] of form) if (typeof value === "string") input[key] = value;
  return input;
}

async function attempt(run: () => Promise<string | void>): Promise<Result> {
  try {
    const done = await run();
    return done ? { done } : null;
  } catch (error) {
    if (error instanceof Refused) return { error: error.message };
    if ((error as { code?: string }).code === "23505") return { error: "That has already been recorded." };
    console.error(error);
    return { error: "Something went wrong and nothing was saved. Please try again." };
  }
}

/** Every new action on the staff side. `what` names it; the rest of the form is its input. */
export async function moreAction(_: Result, form: FormData): Promise<Result> {
  const user = await requireUser();
  const input = read(form);
  const ip = await visitorIp();
  const result = await attempt(async () => {
    await runMore(await db(), user, input.what ?? "", input, (q, event) =>
      q("insert into ops.security_log (user_id, event, ip, kind) values ($1,$2,$3,'change')", [user.id, event.slice(0, 2000), ip]),
    );
    return input.done || "Saved.";
  });
  revalidatePath("/staff", "layout");
  return result;
}

/** A plain button that runs an action and reloads, for one-click things like dismissing a notice. */
export async function quickAction(form: FormData) {
  await moreAction(null, form);
}

export async function endSessionAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("session") ?? "");
  await endSessions(user.id, id === "others" ? "others" : id);
  await record(await db(), id === "others" ? "Logged out every other device." : "Logged out one device.", await visitorIp(), user.id, "security", await visitorAgent());
  revalidatePath("/staff/account");
}

const PICTURES = ["image/jpeg", "image/png", "image/webp"];

async function picture(form: FormData, name: string, max = 1_500_000) {
  const file = form.get(name);
  if (!(file instanceof File) || !file.size) throw new Refused("Choose a picture.");
  if (!PICTURES.includes(file.type)) throw new Refused("Use a JPG, PNG or WebP picture.");
  if (file.size > max) throw new Refused(`The picture is too large. Use one under ${Math.round(max / 1_000_000)} MB.`);
  return { bytes: Buffer.from(await file.arrayBuffer()), type: file.type };
}

export async function uploadProductImage(_: Result, form: FormData): Promise<Result> {
  const user = await requireUser();
  const result = await attempt(async () => {
    if (!has(user, "director", "warehouse", "marketing_manager")) throw new Refused("Your role cannot change product pictures.");
    const id = String(form.get("product_id") ?? "");
    const database = await db();
    if (form.get("remove") === "1") {
      await database.query("update ops.products set image = null, image_type = null where id::text = $1", [id]);
      await record(database, "Removed a product picture.", await visitorIp(), user.id, "change");
      return "Picture removed.";
    }
    const { bytes, type } = await picture(form, "image");
    const [p] = await database.query("update ops.products set image = $2, image_type = $3 where id::text = $1 returning name", [id, bytes, type]);
    if (!p) throw new Refused("That product was not found.");
    await record(database, `Changed the picture of ${p.name}.`, await visitorIp(), user.id, "change");
    return "Picture saved.";
  });
  revalidatePath("/staff/products");
  revalidatePath("/", "layout");
  return result;
}

export async function uploadPaymentProof(_: Result, form: FormData): Promise<Result> {
  const user = await requireUser();
  const result = await attempt(async () => {
    if (!has(user, "accountant", "director")) throw new Refused("Only the accountant or director can attach proof.");
    const { bytes, type } = await picture(form, "proof", 3_000_000);
    const database = await db();
    const [p] = await database.query(
      "update ops.payments set proof = $2, proof_type = $3 where id::text = $1 and voided_at is null returning order_id",
      [String(form.get("payment_id") ?? ""), bytes, type],
    );
    if (!p) throw new Refused("That payment was not found.");
    await record(database, "Attached proof to a transfer.", await visitorIp(), user.id, "change");
    revalidatePath(`/staff/orders/${p.order_id}`);
    return "Proof attached.";
  });
  return result;
}

/** Customers that a new order might belong to, while it is being typed. */
export async function findCustomers(phone: string, name: string) {
  const user = await requireUser();
  if (phone.replace(/\D/g, "").length < 7 && name.trim().length < 3) return [];
  const rows = await lookAlikes((await db()).query, phone.slice(0, 40), name.slice(0, 100));
  return rows.map((r) => ({ id: String(r.id), name: String(r.name), phone: String(r.phone), same: !!r.same_phone, notes: seesCustomers(user) ? String(r.notes ?? "") : "" }));
}

/** A new order from a saved one. The marketing manager still reviews it like any other. */
export async function orderFromTemplate(_: Result, form: FormData): Promise<Result> {
  const user = await requireUser();
  let id = "";
  const result = await attempt(async () => {
    const database = await db();
    const [t] = await database.query(
      "select t.*, c.name, c.phone from ops.order_templates t join ops.customers c on c.id = t.customer_id where t.id::text = $1 and t.active",
      [String(form.get("template_id") ?? "")],
    );
    if (!t) throw new Refused("That saved order was not found.");
    id = await createOrder(database, user, {
      customer_name: t.name, customer_phone: t.phone, fulfilment: t.fulfilment, address: t.address,
      notes: `From the saved order "${t.name}"`, items: JSON.stringify(t.items),
    });
  });
  if (result) return result;
  revalidatePath("/staff", "layout");
  redirect(`/staff/orders/${id}`);
}

/** The same step on many orders at once. Each still goes through every check on its own. */
export async function bulkAction(_: Result, form: FormData): Promise<Result> {
  const user = await requireUser();
  const input = read(form);
  const ids = form.getAll("ids").map(String).slice(0, 100);
  if (!ids.length) return { error: "Tick at least one." };
  const database = await db();
  const from = { ip: await visitorIp(), agent: await visitorAgent() };
  const failed: string[] = [];
  let done = 0;
  for (const id of ids) {
    try {
      if (input.what === "pay_bill") {
        await finance(database, user, "pay_bill", { ...input, bill_id: id }, (q, event) =>
          q("insert into ops.security_log (user_id, event, ip, kind) values ($1,$2,$3,'change')", [user.id, event, from.ip]));
      } else if (["approve", "load_goods"].includes(input.what ?? "")) {
        await act(database, user, id, input.what!, input, from);
      } else {
        return { error: "Unknown action." };
      }
      done++;
    } catch (error) {
      failed.push(error instanceof Refused ? error.message : "could not be done");
    }
  }
  revalidatePath("/staff", "layout");
  const unique = [...new Set(failed)].slice(0, 3).join(" ");
  return failed.length ? { error: `${done} done, ${failed.length} not done. ${unique}` } : { done: `${done} done.` };
}

// ---------- forgotten passwords ----------

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

/** Emails a link that works once, for 30 minutes. The reply is the same whether or not the email is known. */
export async function forgotPassword(_: Result, form: FormData): Promise<Result> {
  const same = { done: "If that email belongs to a member of staff, a link to choose a new password is on its way. It works once, for 30 minutes." };
  if (!mailReady()) return { error: "Emails are not set up yet. Ask the director to reset your password from the Staff page." };
  const email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  const database = await db();
  const ip = await visitorIp();
  const [recent] = await database.query("select count(*)::int as n from ops.security_log where ip = $1 and event like 'Asked for a password link%' and created_at > now() - interval '1 hour'", [ip]);
  if (recent.n >= 5) return same;
  const [user] = await database.query("select id, name, email from ops.users where email = $1 and active", [email]);
  await record(database, `Asked for a password link${user ? "" : " for an unknown email"}.`, ip, user?.id);
  if (!user) return same;
  const token = randomBytes(32).toString("base64url");
  await database.query("insert into ops.password_resets (token_hash, user_id, expires_at) values ($1,$2, now() + interval '30 minutes')", [digest(token), user.id]);
  const link = `${process.env.SITE_URL ?? "https://rilstack.xyz"}/staff/reset?token=${token}`;
  await sendMail(user.email, "Choose a new password", `Hello ${user.name},\n\nUse this link to choose a new password. It works once, for 30 minutes:\n\n${link}\n\nIf you did not ask for this, ignore this email and tell the director.\n\nRick Investments Limited`);
  return same;
}

export async function resetPassword(_: Result, form: FormData): Promise<Result> {
  const token = String(form.get("token") ?? "");
  const password = String(form.get("new_password") ?? "");
  const database = await db();
  const [row] = await database.query(
    `select r.user_id, u.name, u.email from ops.password_resets r join ops.users u on u.id = r.user_id
     where r.token_hash = $1 and r.used_at is null and r.expires_at > now() and u.active`,
    [digest(token)],
  );
  if (!row) return { error: "This link has expired or was already used. Ask for a new one." };
  const problem = passwordProblem(password, [row.name, row.email]);
  if (problem) return { error: problem };
  if (await reused(database, row.user_id, password)) return { error: "Choose a password you have not used before. The last five cannot be used again." };
  await database.query("update ops.password_resets set used_at = now() where token_hash = $1", [digest(token)]);
  await storePassword(database, row.user_id, await hashPassword(password));
  await database.query("delete from ops.sessions where user_id = $1", [row.user_id]);
  await record(database, "Chose a new password from an emailed link.", await visitorIp(), row.user_id);
  return { done: "Password changed. Log in with it and the code from your phone." };
}
