import { db } from "../../../../lib/db.ts";
import { ALERTS, DIRECTOR_MUST, type Alert } from "../../../../lib/notify.ts";
import { MIN_PASSWORD } from "../../../../lib/passwords.ts";
import { ROLES, has, when } from "../../../../lib/rules.ts";
import { mySessions, requireUser } from "../../../../lib/session.ts";
import { changePassword } from "../../actions.ts";
import { endSessionAction, moreAction } from "../../more-actions.ts";
import { ActionForm } from "../../forms.tsx";
import { Text } from "../../order-forms.tsx";

/** "Chrome on Android" from a browser's long description of itself. */
function device(agent: string) {
  if (!agent) return "Unknown device";
  const browser = /Edg\//.test(agent) ? "Edge" : /OPR\//.test(agent) ? "Opera" : /Chrome\//.test(agent) ? "Chrome" : /Firefox\//.test(agent) ? "Firefox" : /Safari\//.test(agent) ? "Safari" : "A browser";
  const system = /iPhone/.test(agent) ? "iPhone" : /iPad/.test(agent) ? "iPad" : /Android/.test(agent) ? "Android" : /Windows/.test(agent) ? "Windows" : /Mac OS/.test(agent) ? "Mac" : /Linux/.test(agent) ? "Linux" : "";
  return system ? `${browser} on ${system}` : browser;
}

export default async function Account() {
  const user = await requireUser();
  const { query: q } = await db();
  const [sessions, [me], people] = await Promise.all([
    mySessions(user.id),
    q("select muted, away_from::text, away_until::text, away_alternate, password_changed_at from ops.users where id = $1", [user.id]),
    q("select id, name, role from ops.users where active and id <> $1 order by name", [user.id]),
  ]);
  const away = me.away_until && me.away_until >= new Date().toISOString().slice(0, 10);
  const director = has(user, "director");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="title">Your account</h1>
        <p className="mt-2 text-ink/75">{user.email}</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="heading">Password</h2>
          <p className="mb-4 mt-1 text-sm text-ink/75">
            Last changed {when(me.password_changed_at)}.
            {has(user, "director", "accountant") && " Yours must be changed every 90 days."} The last five cannot be used again.
          </p>
          <ActionForm action={changePassword} submit="Change password">
            <Text label="Current password" name="password" type="password" autoComplete="current-password" />
            <Text label="New password" name="new_password" type="password" autoComplete="new-password" hint={`At least ${MIN_PASSWORD} characters. Four unrelated words work well.`} />
          </ActionForm>
        </section>

        <section className="card">
          <h2 className="heading">Where you are logged in</h2>
          <p className="mt-1 text-sm text-ink/75">Each login ends after 30 minutes without use. If a phone is lost, log it out here.</p>
          <ul className="mt-4 divide-y divide-line">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span>
                  <b>{device(s.agent)}</b>{s.here && <span className="badge ml-2 bg-mint">This device</span>}
                  <span className="block text-ink/70">{s.ip || "unknown connection"} · since {when(s.started_at)} · last used {when(s.last_seen)}</span>
                </span>
                {!s.here && (
                  <form action={endSessionAction}>
                    <input type="hidden" name="session" value={s.id} />
                    <button className="shrink-0 font-semibold text-danger underline">Log out</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
          {sessions.length > 1 && (
            <form action={endSessionAction} className="mt-3">
              <input type="hidden" name="session" value="others" />
              <button className="btn border border-line">Log out every other device</button>
            </form>
          )}
        </section>

        <section className="card">
          <h2 className="heading">Alerts</h2>
          <p className="mb-4 mt-1 text-sm text-ink/75">Choose what appears in your Alerts.{director && " Security and late-order alerts always reach the director."}</p>
          <ActionForm action={moreAction} hidden={{ what: "alert_choices", done: "Alerts saved." }} submit="Save alerts">
            {(Object.keys(ALERTS) as Alert[]).map((k) => {
              const fixed = director && DIRECTOR_MUST.includes(k);
              return (
                <label key={k} className="flex items-center gap-3 text-sm">
                  <input type="checkbox" name={`alert_${k}`} defaultChecked={fixed || !(me.muted as string[]).includes(k)} disabled={fixed} />
                  {ALERTS[k]}{fixed && <span className="text-ink/60"> (always on)</span>}
                </label>
              );
            })}
          </ActionForm>
        </section>

        <section className="card">
          <h2 className="heading">Away from work</h2>
          {away ? (
            <div className="mt-2 space-y-3 text-sm">
              <p>You are marked away {me.away_from} to {me.away_until}, covered by <b>{people.find((p) => p.id === me.away_alternate)?.name ?? "someone"}</b>. They see a notice on every page.</p>
              <ActionForm action={moreAction} hidden={{ what: "set_away", clear: "1", done: "Welcome back." }} submit="I am back" tone="plain" />
            </div>
          ) : (
            <div className="mt-3">
              <ActionForm action={moreAction} hidden={{ what: "set_away", done: "Marked away." }} submit="Mark me away">
                <div className="grid grid-cols-2 gap-3">
                  <Text label="First day away" name="away_from" type="date" />
                  <Text label="Last day away" name="away_until" type="date" />
                </div>
                <label className="block text-sm font-medium">
                  Who covers your work
                  <select name="alternate" defaultValue="" className="mt-1 w-full rounded-lg border border-ink/45 bg-surface px-3.5 py-2.5 text-base">
                    <option value="" disabled>Choose a person</option>
                    {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({ROLES[p.role as keyof typeof ROLES]})</option>)}
                  </select>
                </label>
              </ActionForm>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
