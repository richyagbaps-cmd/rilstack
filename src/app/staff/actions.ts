"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "../../lib/db.ts";
import { MIN_PASSWORD, checkPassword, hashPassword } from "../../lib/passwords.ts";
import { ROLES } from "../../lib/rules.ts";
import { endSession, requireUser, startSession, startTestSession } from "../../lib/session.ts";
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
  const check = await checkPassword(await db(), input.email ?? "", input.password ?? "");
  if (!check.ok) return { error: check.error };
  await startSession(check.id);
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
  redirect(`/staff/orders/${id}`);
}

export async function orderAction(_: Result, form: FormData): Promise<Result> {
  const user = await requireUser();
  const input = read(form);
  const result = await attempt(async () =>
    act(await db(), user, input.order_id ?? "", input.action ?? "", input),
  );
  revalidatePath("/staff", "layout");
  return result;
}

function newPassword(value = "") {
  if (isTestMode()) throw new Refused("Passwords cannot be changed in the test version.");
  if (value.length < MIN_PASSWORD) {
    throw new Refused(`Use a password of at least ${MIN_PASSWORD} characters.`);
  }
  return hashPassword(value);
}

async function requireDirector() {
  if (isTestMode()) throw new Refused("Staff accounts cannot be changed in the test version.");
  const user = await requireUser();
  if (user.role !== "director") throw new Refused("Only the director can manage staff.");
  return user;
}

export async function addStaff(_: Result, form: FormData): Promise<Result> {
  const input = read(form);
  const result = await attempt(async () => {
    await requireDirector();
    const name = (input.name ?? "").trim();
    const email = (input.email ?? "").trim().toLowerCase();
    if (!name) throw new Refused("Enter a name.");
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Refused("Enter a valid email address.");
    if (!Object.hasOwn(ROLES, input.role ?? "")) throw new Refused("Choose a role.");
    const database = await db();
    const taken = await database.query("select 1 from ops.users where email = $1", [email]);
    if (taken.length) throw new Refused("That email address already has an account.");
    await database.query(
      "insert into ops.users (name, email, role, password_hash) values ($1,$2,$3,$4)",
      [name, email, input.role, await newPassword(input.password)],
    );
  });
  revalidatePath("/staff/team");
  return result ?? { done: "Account created." };
}

export async function updateStaff(_: Result, form: FormData): Promise<Result> {
  const input = read(form);
  const result = await attempt(async () => {
    const director = await requireDirector();
    if (input.user_id === director.id) {
      throw new Refused("You cannot change your own account here.");
    }
    const database = await db();
    if (input.action === "reset") {
      await database.query(
        `update ops.users set password_hash = $2, failed_attempts = 0, locked_until = null
         where id::text = $1`,
        [input.user_id, await newPassword(input.password)],
      );
    } else {
      await database.query("update ops.users set active = $2 where id::text = $1", [
        input.user_id,
        input.action === "activate",
      ]);
    }
    await database.query("delete from ops.sessions where user_id::text = $1", [input.user_id]);
  });
  revalidatePath("/staff/team");
  return result ?? { done: "Saved." };
}

export async function changePassword(_: Result, form: FormData): Promise<Result> {
  const user = await requireUser();
  const input = read(form);
  const result = await attempt(async () => {
    const database = await db();
    const hash = await newPassword(input.new_password);
    const check = await checkPassword(database, user.email, input.password ?? "");
    if (!check.ok) {
      throw new Refused(check.error.startsWith("Wrong") ? "Your current password is wrong." : check.error);
    }
    await database.query("update ops.users set password_hash = $2 where id = $1", [user.id, hash]);
    await database.query("delete from ops.sessions where user_id = $1", [user.id]);
    await startSession(user.id);
  });
  return result ?? { done: "Password changed." };
}
