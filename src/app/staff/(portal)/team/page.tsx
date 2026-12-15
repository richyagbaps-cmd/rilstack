import { redirect } from "next/navigation";
import { db } from "../../../../lib/db.ts";
import { ROLES, type Role } from "../../../../lib/rules.ts";
import { requireUser } from "../../../../lib/session.ts";
import { addStaff, updateStaff } from "../../actions.ts";
import { ActionForm, field } from "../../forms.tsx";
import { Text } from "../../order-forms.tsx";

export default async function Team() {
  const user = await requireUser();
  if (user.role !== "director") redirect("/staff");
  const staff = await (await db()).query(
    "select id, name, email, role, active from ops.users order by active desc, name",
  );
  return (
    <div className="max-w-3xl space-y-10">
      <section>
        <h1 className="text-2xl font-bold">Staff</h1>
        <ul className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
          {staff.map((s) => (
            <li key={s.id} className="py-3">
              <p>
                <span className="font-semibold">{s.name}</span>, {ROLES[s.role as Role].toLowerCase()}
                {!s.active && <span className="text-red-800"> (access removed)</span>}
              </p>
              <p className="text-sm text-slate-600">{s.email}</p>
              {s.id !== user.id && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm underline">Manage</summary>
                  <div className="mt-4 space-y-6">
                    <ActionForm
                      action={updateStaff}
                      hidden={{ user_id: s.id, action: "reset" }}
                      submit="Set new password"
                      tone="plain"
                    >
                      <Text label="New password" name="password" type="password" autoComplete="new-password" />
                    </ActionForm>
                    <ActionForm
                      action={updateStaff}
                      hidden={{ user_id: s.id, action: s.active ? "deactivate" : "activate" }}
                      submit={s.active ? "Remove access" : "Restore access"}
                      tone={s.active ? "danger" : "plain"}
                    />
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-4 text-lg font-semibold">Add a staff member</h2>
        <ActionForm key={staff.length} action={addStaff} submit="Create account">
          <div className="grid gap-4 sm:grid-cols-2">
            <Text label="Name" name="name" />
            <Text label="Email" name="email" type="email" />
            <label className="block text-sm font-medium">
              Role
              <select className={field} name="role" defaultValue="">
                <option value="" disabled>
                  Choose a role
                </option>
                {Object.entries(ROLES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <Text
              label="Temporary password"
              name="password"
              type="password"
              autoComplete="new-password"
              hint="At least 10 characters. Ask them to change it."
            />
          </div>
        </ActionForm>
      </section>
    </div>
  );
}
