import { redirect } from "next/navigation";
import { db } from "../../../../lib/db.ts";
import { MIN_PASSWORD } from "../../../../lib/passwords.ts";
import { ROLES, has, type Role } from "../../../../lib/rules.ts";
import { requireUser } from "../../../../lib/session.ts";
import { Initials } from "../../drawings.tsx";
import { addStaff, updateStaff } from "../../actions.ts";
import { ActionForm, field } from "../../forms.tsx";
import { Text } from "../../order-forms.tsx";
import { PdfLink, Top } from "../../pieces.tsx";

const when = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Lagos",
});
const OwnPassword = () => (
  <Text label="Your own password" name="own_password" type="password" autoComplete="current-password" />
);

export default async function Team() {
  const user = await requireUser();
  if (!has(user, "director")) redirect("/staff");
  const database = await db();
  const staff = await database.query(
    `select id, name, email, role, extra_roles, active, historical,
            case when signer_until > now() then
              ((signer_until at time zone 'Africa/Lagos')::date - 1)::text end as signs_until, totp_secret is not null as enrolled
     from ops.users where email not like '%@system.invalid' and not referrer order by historical, active desc, name`,
  );
  const log = await database.query(
    `select l.id, l.event, l.ip, l.created_at, u.name from ops.security_log l
     left join ops.users u on u.id = l.user_id
     where l.kind = 'security' order by l.id desc limit 50`,
  );
  return (
    <div className="max-w-3xl space-y-10">
      <section>
        <Top title="Staff"><PdfLink what="team" /></Top>
        <ul className="mt-4 card-list">
          {staff.map((s) => (
            <li key={s.id} className="flex gap-4 py-4">
              <Initials name={s.name} />
              <div className="min-w-0 flex-1">
              <p>
                <span className="font-semibold">{s.name}</span>, {[s.role, ...s.extra_roles].map((r) => ROLES[r as Role].toLowerCase()).join(", ")}
                {s.historical ? <span> (from old records, cannot log in)</span> : !s.active && <span className="text-danger"> (access removed)</span>}
              </p>
              {!s.historical && <p className="text-sm text-ink/75">{s.email}, {s.enrolled ? "phone codes on" : "phone codes not set up yet"}
                {s.signs_until && `, signs for the director until ${s.signs_until}`}</p>}
              {s.id !== user.id && !s.historical && (
                <details className="mt-2">
                  <summary className="more">Manage</summary>
                  <div className="mt-4 space-y-6">
                    <ActionForm
                      key={`${s.role}-${s.extra_roles}`}
                      action={updateStaff}
                      hidden={{ user_id: s.id, action: "roles" }}
                      submit="Save roles"
                      tone="plain"
                    >
                      <label className="block text-sm font-medium">
                        Main role
                        <select className={field} name="role" defaultValue={s.role}>
                          {Object.entries(ROLES).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <fieldset className="text-sm">
                        <legend className="font-medium">Also works as</legend>
                        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
                          {Object.entries(ROLES).map(([value, label]) => (
                            <label key={value} className="flex items-center gap-2">
                              <input type="checkbox" name={`also_${value}`} defaultChecked={s.extra_roles.includes(value)} />
                              {label}
                            </label>
                          ))}
                        </div>
                      </fieldset>
                      <OwnPassword />
                    </ActionForm>
                    <ActionForm
                      key={`signs-${s.signs_until}`}
                      action={updateStaff}
                      hidden={{ user_id: s.id, action: "stand_in" }}
                      submit="Save stand-in"
                      tone="plain"
                    >
                      <Text
                        label="Signs for the director until"
                        name="until"
                        type="date"
                        value={s.signs_until ?? ""}
                        hint="For when you are away, at most 30 days. Clear the date to stop it. They cannot sign what they prepared."
                      />
                      <OwnPassword />
                    </ActionForm>
                    <ActionForm
                      action={updateStaff}
                      hidden={{ user_id: s.id, action: "reset" }}
                      submit="Set new password"
                      tone="plain"
                    >
                      <Text label="New password" name="password" type="password" autoComplete="new-password" />
                      <OwnPassword />
                    </ActionForm>
                    {s.enrolled && (
                      <ActionForm
                        action={updateStaff}
                        hidden={{ user_id: s.id, action: "new_phone" }}
                        submit="Set up a new phone"
                        tone="plain"
                      >
                        <p className="text-sm text-ink/75">
                          For a lost or changed phone. Speak to them first: the next person to log in with
                          their password sets up the new phone.
                        </p>
                        <OwnPassword />
                      </ActionForm>
                    )}
                    <ActionForm
                      action={updateStaff}
                      hidden={{ user_id: s.id, action: s.active ? "deactivate" : "activate" }}
                      submit={s.active ? "Remove access" : "Restore access"}
                      tone={s.active ? "danger" : "plain"}
                    >
                      <OwnPassword />
                    </ActionForm>
                  </div>
                </details>
              )}
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section id="add" className="card scroll-mt-6">
        <h2 className="mb-4 heading">Add a staff member</h2>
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
              hint={`At least ${MIN_PASSWORD} characters. They must replace it when they first log in.`}
            />
            <OwnPassword />
          </div>
        </ActionForm>
      </section>
      <section>
        <h2 className="heading">Security log</h2>
        <p className="mt-1 text-sm text-ink/75">
          The last 50 logins and account changes. If you see one nobody made, set that person a new password.
        </p>
        <ul className="mt-4 card-list text-sm">
          {log.map((l) => (
            <li key={l.id} className="py-2">
              <p>
                {l.name && <strong>{l.name}: </strong>}
                {l.event}
              </p>
              <p className="text-ink/75">
                {when.format(new Date(l.created_at))}, from {l.ip}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
