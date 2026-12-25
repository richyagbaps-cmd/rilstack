"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { saveProduct, saveSite } from "../../lib/catalog.ts";
import { db } from "../../lib/db.ts";
import { finance } from "../../lib/finance.ts";
import { checkCode, enrol } from "../../lib/codes.ts";
import { countFailure, isThrottled, record } from "../../lib/guard.ts";
import { checkPassword, hashPassword, passwordProblem, reused, storePassword } from "../../lib/passwords.ts";
import { changeStock } from "../../lib/stock.ts";
import { storeSignature } from "../../lib/signature.ts";
import { isOffline } from "../../lib/offline.ts";
import { outsideAllowedPlaces } from "../../lib/controls.ts";
import { ROLES, has, today, type Role } from "../../lib/rules.ts";
import {
  endSession,
  requirePending,
  requireUser,
  requireVerified,
  startSession,
  startTestSession,
  visitorAgent,
  visitorIp,
} from "../../lib/session.ts";
import { isTestMode, testEmail } from "../../lib/test-mode.ts";
import { Refused, act, createOrder, type Input } from "../../lib/workflow.ts";

export type Result = { error?: string; done?: string } | null;

function read(form: FormData): Input {
  const input: Input = {};
  for (const [key, value] of form) if (typeof value === "string") input[key] = value;
  return input;
}

async function attempt(run: () => Promise<void>): Promise<Result> {
  try {
    await run();
    return null;
  } catch (error) {
    if (error instanceof Refused) return { error: error.message };
    if ((error as { code?: string }).code === "23505") {
      return { error: "That has already been recorded." };
    }
    console.error(error);
    return { error: "Something went wrong and nothing was saved. Please try again." };
  }
}

export async function login(_: Result, form: FormData): Promise<Result> {
  const input = read(form);
  if (isTestMode()) {
    const role = input.role ?? "";
    if (!Object.hasOwn(ROLES, role)) return { error: "Choose a role." };
    const code = await checkPassword(await db(), testEmail(role), input.password ?? "");
    if (!code.ok) return { error: code.error.replace("email or password", "code") };
    await startTestSession(role);
    redirect("/staff");
  }
  const database = await db();
  const ip = await visitorIp();
  if (await isThrottled(database, ip)) return { error: THROTTLED };
  const check = await checkPassword(database, input.email ?? "", input.password ?? "", { more: true });
  if (!check.ok) {
    await countFailure(database, ip);
    await record(database, check.id ? check.error : "Login tried with an unknown email.", ip, check.id, "security", await visitorAgent());
    return { error: check.error };
  }
  const blocked = await outsideAllowedPlaces(database, check.id, ip);
  if (blocked) {
    await record(database, `Login refused: ${ip} is not one of the director's allowed connections.`, ip, check.id);
    return { error: blocked };
  }
  // Phone keys never leave the live database. Offline, having this computer is the second step.
  if (isOffline()) {
    await startSession(check.id, true);
    redirect("/staff/finance");
  }
  await startSession(check.id, false);
  redirect("/staff/verify");
}

const ONLINE_ONLY = "Do this on the live site, not in the offline copy.";
const THROTTLED = "Too many wrong attempts from this connection. Try again in 15 minutes.";

/** The second step of logging in: the code from the phone, or a recovery code. */
export async function verifyCode(_: Result, form: FormData): Promise<Result> {
  const user = await requirePending();
  const database = await db();
  const ip = await visitorIp();
  if (await isThrottled(database, ip)) return { error: THROTTLED };
  const problem = await checkCode(database, user.id, read(form).code ?? "");
  if (problem) {
    await countFailure(database, ip);
    await record(database, "Right password, but a wrong code.", ip, user.id);
    return problem;
  }
  await startSession(user.id, true);
  await record(database, "Logged in.", ip, user.id, "security", await visitorAgent());
  redirect("/staff");
}

/** The first login: turns on codes from the phone. */
export async function setUpCode(_: Result, form: FormData): Promise<Result> {
  const user = await requirePending();
  if (user.enrolled || !user.setup) redirect("/staff/verify");
  const database = await db();
  const problem = await enrol(database, user.id, user.setup, read(form).code ?? "");
  if (problem) return problem;
  await startSession(user.id, true);
  await record(database, "Set up codes from a phone and logged in.", await visitorIp(), user.id);
  redirect("/staff");
}

export async function logout() {
  await endSession();
  redirect("/staff/login");
}

export async function placeOrder(_: Result, form: FormData): Promise<Result> {
  const user = await requireUser();
  let id = "";
  const result = await attempt(async () => {
    id = await createOrder(await db(), user, read(form));
  });
  if (result) return result;
  revalidatePath("/staff", "layout");
  // Straight on to WhatsApp, so a copy of every order is kept there too.
  redirect(`/staff/orders/${id}?whatsapp=1`);
}

export async function orderAction(_: Result, form: FormData): Promise<Result> {
  const user = await requireUser();
  const input = read(form);
  const from = {
    ip: await visitorIp(),
    agent: ((await headers()).get("user-agent") ?? "").slice(0, 300),
  };
  const result = await attempt(async () =>
    act(await db(), user, input.order_id ?? "", input.action ?? "", input, from),
  );
  revalidatePath("/staff", "layout");
  return result;
}

/** Everything done to the books. The audit line is saved together with the change. */
export async function bookAction(_: Result, form: FormData): Promise<Result> {
  const user = await requireUser();
  const input = read(form);
  const ip = await visitorIp();
  let done = "";
  const result = await attempt(async () => {
    const database = await db();
    done = await finance(database, user, input.action ?? "", input, (query, event) =>
      record({ ...database, query }, event, ip, user.id, "change"),
    );
  });
  revalidatePath("/staff", "layout");
  return result ?? { done: `${done}.` };
}

export async function productAction(_: Result, form: FormData): Promise<Result> {
  const user = await requireUser();
  const result = await attempt(async () => {
    const database = await db();
    const event = await saveProduct(database, user, read(form));
    await record(database, event, await visitorIp(), user.id, "change");
  });
  revalidatePath("/staff/products");
  revalidatePath("/products");
  revalidatePath("/");
  return result ?? { done: "Saved." };
}

export async function stockAction(_: Result, form: FormData): Promise<Result> {
  const user = await requireUser();
  let done = "";
  const result = await attempt(async () => {
    const database = await db();
    done = await changeStock(database, user, read(form));
    await record(database, done, await visitorIp(), user.id, "change");
  });
  revalidatePath("/staff/stock");
  revalidatePath("/staff/products");
  revalidatePath("/products");
  revalidatePath("/");
  return result ?? { done: `${done}.` };
}

export async function siteAction(_: Result, form: FormData): Promise<Result> {
  const user = await requireUser();
  const result = await attempt(async () => {
    if (isOffline()) throw new Refused(ONLINE_ONLY);
    const database = await db();
    const event = await saveSite(database, user, read(form));
    await record(database, event, await visitorIp(), user.id, "change");
  });
  revalidatePath("/", "layout");
  return result ?? { done: "Saved. The website now shows this." };
}

function newPassword(value = "", about: string[] = []) {
  if (isOffline()) throw new Refused(ONLINE_ONLY);
  if (isTestMode()) throw new Refused("Passwords cannot be changed in the test version.");
  const problem = passwordProblem(value, about);
  if (problem) throw new Refused(problem);
  return hashPassword(value);
}

/** Managing staff needs the director's password too, in case a computer is left unlocked. */
async function requireDirector(input: Input) {
  if (isOffline()) throw new Refused(ONLINE_ONLY);
  if (isTestMode()) throw new Refused("Staff accounts cannot be changed in the test version.");
  const user = await requireUser();
  if (!has(user, "director")) throw new Refused("Only the director can manage staff.");
  const check = await checkPassword(await db(), user.email, input.own_password ?? "");
  if (!check.ok) {
    throw new Refused(check.error.startsWith("Wrong") ? "Your own password is wrong." : check.error);
  }
  return user;
}

export async function addStaff(_: Result, form: FormData): Promise<Result> {
  const input = read(form);
  const result = await attempt(async () => {
    const director = await requireDirector(input);
    const name = (input.name ?? "").trim();
    const email = (input.email ?? "").trim().toLowerCase();
    if (!name) throw new Refused("Enter a name.");
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Refused("Enter a valid email address.");
    if (!Object.hasOwn(ROLES, input.role ?? "")) throw new Refused("Choose a role.");
    const database = await db();
    const taken = await database.query("select 1 from ops.users where email = $1", [email]);
    if (taken.length) throw new Refused("That email address already has an account.");
    await database.query(
      "insert into ops.users (name, email, role, password_hash, must_change) values ($1,$2,$3,$4,true)",
      [name, email, input.role, await newPassword(input.password, [name, email])],
    );
    await record(database, `Added ${name} as ${ROLES[input.role as Role].toLowerCase()}.`, await visitorIp(), director.id);
  });
  revalidatePath("/staff/team");
  return result ?? { done: "Account created." };
}

export async function updateStaff(_: Result, form: FormData): Promise<Result> {
  const input = read(form);
  const result = await attempt(async () => {
    const director = await requireDirector(input);
    if (input.user_id === director.id) {
      throw new Refused("You cannot change your own account here.");
    }
    const database = await db();
    const [person] = await database.query("select name, email from ops.users where id::text = $1", [
      input.user_id,
    ]);
    if (!person) throw new Refused("That account does not exist.");
    let did = "";
    if (input.action === "reset") {
      did = `Set a new password for ${person.name}.`;
      await database.query(
        `update ops.users set password_hash = $2, must_change = true, failed_attempts = 0, locked_until = null
         where id::text = $1`,
        [input.user_id, await newPassword(input.password, [person.name, person.email])],
      );
    } else if (input.action === "new_phone") {
      did = `Cleared the phone codes of ${person.name}.`;
      await database.query(
        "update ops.users set totp_secret = null, recovery_hashes = '{}' where id::text = $1",
        [input.user_id],
      );
    } else if (input.action === "roles") {
      const role = input.role ?? "";
      if (!Object.hasOwn(ROLES, role)) throw new Refused("Choose a role.");
      const extra = Object.keys(ROLES).filter((r) => r !== role && input[`also_${r}`] === "on");
      const names = [role, ...extra].map((r) => ROLES[r as Role].toLowerCase()).join(", ");
      did = `Set the roles of ${person.name} to ${names}.`;
      await database.query("update ops.users set role = $2, extra_roles = $3 where id::text = $1", [
        input.user_id,
        role,
        extra,
      ]);
    } else if (input.action === "stand_in") {
      const until = input.until ?? "";
      if (until && (until < today() || Date.parse(until) > Date.now() + 31 * 86_400_000)) {
        throw new Refused("Choose a last day within the next 30 days.");
      }
      did = until
        ? `Let ${person.name} sign for the director until the end of ${until}.`
        : `Stopped ${person.name} signing for the director.`;
      await database.query(
        `update ops.users set signer_until = ($2::date + 1)::timestamp at time zone 'Africa/Lagos'
         where id::text = $1`,
        [input.user_id, until || null],
      );
    } else {
      did = `${input.action === "activate" ? "Restored" : "Removed"} access for ${person.name}.`;
      await database.query("update ops.users set active = $2 where id::text = $1", [
        input.user_id,
        input.action === "activate",
      ]);
    }
    // Roles are read on every request; only these changes must end open sessions.
    if (input.action !== "roles" && input.action !== "stand_in") {
      await database.query("delete from ops.sessions where user_id::text = $1", [input.user_id]);
    }
    await record(database, did, await visitorIp(), director.id);
  });
  revalidatePath("/staff/team");
  return result ?? { done: "Saved." };
}

export async function changePassword(_: Result, form: FormData): Promise<Result> {
  const user = await requireVerified();
  const input = read(form);
  const result = await attempt(async () => {
    const database = await db();
    if (input.new_password === input.password) throw new Refused("Choose a different password.");
    const hash = await newPassword(input.new_password, [user.name, user.email]);
    const check = await checkPassword(database, user.email, input.password ?? "");
    if (!check.ok) {
      throw new Refused(check.error.startsWith("Wrong") ? "Your current password is wrong." : check.error);
    }
    if (await reused(database, user.id, input.new_password ?? "")) {
      throw new Refused("Choose a password you have not used before. The last five cannot be used again.");
    }
    await storePassword(database, user.id, hash);
    await database.query("delete from ops.sessions where user_id = $1", [user.id]);
    await startSession(user.id, true);
    await record(database, "Changed their password.", await visitorIp(), user.id);
  });
  if (!result && user.must_change) redirect("/staff");
  return result ?? { done: "Password changed." };
}

/** The director's signature for invoices and waybills. Needs the director's password, and goes into the audit log. */
export async function saveSignature(_: Result, form: FormData): Promise<Result> {
  const input = read(form);
  const result = await attempt(async () => {
    const director = await requireDirector(input);
    const database = await db();
    const problem = await storeSignature(database.query, director.id, input.picture ?? "");
    if (problem) throw new Refused(problem);
    await record(database, "Changed the signature on invoices and waybills.", await visitorIp(), director.id);
  });
  revalidatePath("/staff/settings");
  return result ?? { done: "Signature saved. It now appears on every signed invoice and waybill." };
}
