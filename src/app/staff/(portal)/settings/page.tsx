import type { Row } from "../../../../lib/db.ts";
import { notFound } from "next/navigation";
import { binnedProducts } from "../../../../lib/catalog.ts";
import { controls, DEFAULT_SLA } from "../../../../lib/controls.ts";
import { db } from "../../../../lib/db.ts";
import { mailReady } from "../../../../lib/mail.ts";
import { ROLES, STATUSES, has, naira, today, when, type Status } from "../../../../lib/rules.ts";
import { requireUser, visitorIp } from "../../../../lib/session.ts";
import { moreAction, quickAction } from "../../more-actions.ts";
import { ActionForm } from "../../forms.tsx";
import { saveSignature } from "../../actions.ts";
import { SignaturePicker } from "../../signature-picker.tsx";
import { Stamp } from "../../stamp.tsx";
import { hasSignature } from "../../../../lib/signature.ts";
import { stampDate } from "../../../../lib/stamp.ts";
import { Text } from "../../order-forms.tsx";

const select = "mt-1 w-full rounded-lg border border-ink/45 bg-surface px-3.5 py-2.5 text-base";
const naira0 = (kobo: number) => (kobo ? String(kobo / 100) : "");

function People({ people, name = "user_id", label = "Person" }: { people: Row[]; name?: string; label?: string }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <select name={name} className={select} defaultValue="">
        <option value="" disabled>Choose a person</option>
        {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({ROLES[p.role as keyof typeof ROLES]})</option>)}
      </select>
    </label>
  );
}

export default async function Settings() {
  const user = await requireUser();
  if (!has(user, "director")) notFound();
  const { query: q } = await db();
  const c = await controls(q);
  const [people, notices, grants, signers, targets, years, binned, [backup], [check]] = await Promise.all([
    q("select id, name, role from ops.users where active order by name"),
    q("select id, body, ends_at from ops.announcements where ends_at > now() order by created_at desc"),
    q("select g.id, u.name, g.role, g.starts_at, g.ends_at, g.reason from ops.grants g join ops.users u on u.id = g.user_id where g.ended_at is null and g.ends_at > now() order by g.ends_at"),
    q("select id, name, signer_from, signer_until from ops.users where signer_until > now() order by name"),
    q("select t.period, t.amount_kobo, u.name from ops.targets t join ops.users u on u.id = t.user_id where t.period >= $1 order by t.period, u.name", [today().slice(0, 4)]),
    q("select year, closed_at from ops.closed_years order by year desc"),
    binnedProducts(q),
    q("select value from ops.settings where key = 'backup'"),
    q("select value from ops.settings where key = 'backup_check'"),
  ]);
  const ip = await visitorIp();
  const signed = await hasSignature(q);
  const sellers = people.filter((p) => ["field_marketer", "marketing_officer", "marketing_manager"].includes(p.role));
  const lastYear = Number(today().slice(0, 4)) - 1;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="title">Settings</h1>
        <p className="mt-2 max-w-2xl text-ink/75">Controls only the director can change. Every change here goes into the audit log.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card space-y-3">
          <h2 className="heading">Backups</h2>
          <p className="text-sm">Last copy saved: <b>{backup ? when(backup.value.at) : "never"}</b></p>
          <p className="text-sm">
            Last restore test:{" "}
            {check ? (
              <b className={check.value.ok ? "text-leaf" : "text-danger"}>
                {check.value.ok ? `passed, ${check.value.records} records came back` : `FAILED: ${check.value.problem}`} ({when(check.value.at)})
              </b>
            ) : <b className="text-maize">not run yet</b>}
          </p>
          <p className="text-sm text-ink/75">The office computer saves a copy every night and, once a month, restores the newest copy into a scratch database to prove it works.</p>
        </section>

        <section className="card space-y-3">
          <h2 className="heading">Your data</h2>
          <p className="text-sm text-ink/75">Download every record in one file you own: orders, customers, documents, payments, the books, stock and the audit log. Passwords and phone keys are left out.</p>
          <div className="flex flex-wrap gap-3">
            <a href="/staff/export?format=json" className="btn bg-brand text-onbrand">Download everything (JSON)</a>
            <a href="/staff/export?format=csv" className="btn bg-sky text-ink">Download as spreadsheets (CSV, zipped)</a>
          </div>
          <p className="text-sm text-ink/75">Records are kept for {c.retention_years} years; the audit log is kept for ever.</p>
        </section>
      </div>

      <section className="card">
        <h2 className="heading">Safety and timing</h2>
        <div className="mt-4">
          <ActionForm action={moreAction} hidden={{ what: "save_controls" }} submit="Save the controls">
            <div className="grid gap-4 sm:grid-cols-2">
              <Text label="Director logins only from these connections" name="director_ips" value={c.director_ips.join(", ")}
                hint={`Leave empty to allow anywhere. You are on ${ip} now; add it before saving, or you could lock yourself out.`} />
              <Text label="Keep records for (years)" name="retention_years" type="number" value={String(c.retention_years)} />
              <Text label="Bills from this amount need the director (₦)" name="director_above" value={naira0(c.director_above)} hint="Leave empty for no limit." />
              <Text label="Bills from this amount need the accountant and the director (₦)" name="both_above" value={naira0(c.both_above)} />
              <Text label="Petty cash held by" name="petty_custodian" value={c.petty_custodian} />
              <Text label="Petty cash float (₦)" name="petty_float" value={naira0(c.petty_float)} hint="Topping up brings petty cash back to this amount." />
            </div>
            <fieldset>
              <legend className="text-sm font-medium">Hours an order may wait at each step before it is flagged as late</legend>
              <div className="mt-2 grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {(Object.keys(DEFAULT_SLA) as Status[]).map((s) => (
                  <label key={s} className="block text-sm">
                    {STATUSES[s]}
                    <input name={`sla_${s}`} type="number" min={1} max={720} defaultValue={c.sla_hours[s]} className={select} />
                  </label>
                ))}
              </div>
            </fieldset>
          </ActionForm>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card space-y-4">
          <h2 className="heading">Notice to all staff</h2>
          {notices.map((n) => (
            <form key={n.id} action={quickAction} className="flex items-start justify-between gap-3 rounded-lg border border-line p-3 text-sm">
              <input type="hidden" name="what" value="end_notice" />
              <input type="hidden" name="notice_id" value={n.id} />
              <span>{n.body}<span className="block text-ink/60">Until {when(n.ends_at)}</span></span>
              <button className="shrink-0 underline">Take down</button>
            </form>
          ))}
          <ActionForm action={moreAction} hidden={{ what: "post_notice", done: "Notice posted." }} submit="Post the notice">
            <Text label="Notice" name="body" hint="Such as: Office closed Friday. Shown at the top of every staff page until dismissed." />
            <Text label="Show for (days)" name="days" type="number" value="7" />
          </ActionForm>
        </section>

        <section className="card space-y-4 lg:col-span-2">
          <h2 className="heading">Your signature and the company stamp</h2>
          <p className="text-sm text-ink/75">
            Every invoice and waybill you sign carries your signature with the round company stamp over it. Documents signed on your behalf get the stamp and
            the other person&rsquo;s name, never your signature. The picture is kept in the database only, and only signed-in staff can see it.
          </p>
          <div className="flex flex-wrap items-end gap-6 rounded-lg bg-white p-5 text-black ring-1 ring-line">
            <div className="relative w-[280px]">
              <div className="flex h-[72px] items-end px-2">
                {signed ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src="/staff/signature" alt="Your signature" className="max-h-[66px] w-auto max-w-[200px]" />
                ) : (
                  <span className="pb-1 text-sm text-black/50">No signature yet</span>
                )}
              </div>
              <div className="border-t border-black" />
              <p className="mt-1 text-sm font-bold">{user.name}</p>
              <p className="text-xs text-black/60">Director</p>
              <Stamp date={stampDate(new Date())} size={128} className="pointer-events-none absolute -top-4 left-[150px] -rotate-[10deg] opacity-90" />
            </div>
          </div>
          <ActionForm action={saveSignature} submit={signed ? "Replace my signature" : "Save my signature"}>
            <SignaturePicker />
            <Text label="Your password" name="own_password" type="password" hint="Needed to change your signature." />
          </ActionForm>
        </section>

        <section className="card space-y-4">
          <h2 className="heading">Signing on your behalf</h2>
          <p className="text-sm text-ink/75">Someone you name can approve and sign at the three gates for a set time. Documents say &ldquo;on behalf of the director&rdquo;. It ends by itself.</p>
          {signers.map((s) => (
            <form key={s.id} action={quickAction} className="flex items-center justify-between gap-3 rounded-lg border border-line p-3 text-sm">
              <input type="hidden" name="what" value="set_signer" />
              <input type="hidden" name="user_id" value={s.id} />
              <input type="hidden" name="clear" value="1" />
              <span><b>{s.name}</b> until {when(s.signer_until)}</span>
              <button className="underline">End now</button>
            </form>
          ))}
          <ActionForm action={moreAction} hidden={{ what: "set_signer" }} submit="Let them sign">
            <People people={people.filter((p) => p.role !== "director")} />
            <div className="grid grid-cols-2 gap-3">
              <Text label="From" name="from" type="date" value={today()} />
              <Text label="Until" name="until" type="date" />
            </div>
          </ActionForm>
        </section>

        <section className="card space-y-4">
          <h2 className="heading">Lend a role for a few days</h2>
          <p className="text-sm text-ink/75">For emergencies, such as the accountant being off sick. The role ends by itself and is written loudly in the audit log.</p>
          {grants.map((g) => (
            <form key={g.id} action={quickAction} className="flex items-start justify-between gap-3 rounded-lg border border-maize/40 bg-note p-3 text-sm">
              <input type="hidden" name="what" value="end_grant" />
              <input type="hidden" name="grant_id" value={g.id} />
              <span><b>{g.name}</b> is also {ROLES[g.role as keyof typeof ROLES]} until {when(g.ends_at)}<span className="block text-ink/70">{g.reason}</span></span>
              <button className="shrink-0 underline">End now</button>
            </form>
          ))}
          <ActionForm action={moreAction} hidden={{ what: "grant_role" }} submit="Lend the role">
            <People people={people.filter((p) => p.role !== "director")} />
            <label className="block text-sm font-medium">
              Role
              <select name="role" className={select} defaultValue="">
                <option value="" disabled>Choose a role</option>
                {Object.entries(ROLES).filter(([r]) => r !== "director").map(([r, label]) => <option key={r} value={r}>{label}</option>)}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <Text label="From" name="from" type="date" value={today()} />
              <Text label="Until" name="until" type="date" />
            </div>
            <Text label="Reason" name="reason" />
          </ActionForm>
        </section>

        <section className="card space-y-4">
          <h2 className="heading">Sales targets</h2>
          {targets.length > 0 && (
            <ul className="divide-y divide-line text-sm">
              {targets.map((t) => (
                <li key={t.period + t.name} className="flex justify-between py-2"><span>{t.name}, {t.period}</span><span className="tabular-nums">{naira(Number(t.amount_kobo))}</span></li>
              ))}
            </ul>
          )}
          <ActionForm action={moreAction} hidden={{ what: "set_target" }} submit="Set the target">
            <People people={sellers} />
            <div className="grid grid-cols-2 gap-3">
              <Text label="Month or quarter" name="period" value={today().slice(0, 7)} hint="2026-12 or 2026-Q4" />
              <Text label="Target (₦)" name="amount" hint="Empty removes it." />
            </div>
          </ActionForm>
        </section>

        <section className="card space-y-4">
          <h2 className="heading">Close a financial year</h2>
          <p className="text-sm text-ink/75">Moves the year&rsquo;s income and costs into retained earnings and locks every month of it. Balances carry into the new year by themselves. Only you can reopen it.</p>
          {years.map((y) => (
            <details key={y.year} className="rounded-lg border border-line p-3 text-sm">
              <summary className="row">{y.year} closed {when(y.closed_at)}</summary>
              <div className="mt-3">
                <ActionForm action={moreAction} hidden={{ what: "reopen_year", year: String(y.year) }} submit={`Reopen ${y.year}`} tone="danger">
                  <Text label="Reason" name="note" />
                </ActionForm>
              </div>
            </details>
          ))}
          {!years.some((y) => y.year === lastYear) && (
            <ActionForm action={moreAction} hidden={{ what: "close_year", year: String(lastYear) }} submit={`Close ${lastYear}`} />
          )}
        </section>

        <section className="card space-y-4">
          <h2 className="heading">Recycle bin</h2>
          <p className="text-sm text-ink/75">Nothing is deleted outright. Products can be brought back for 30 days; customers are in Customers, Recycle bin.</p>
          <ul className="divide-y divide-line text-sm">
            {binned.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2">
                <span>{p.name}<span className="ml-2 text-ink/60">binned {when(p.deleted_at)}</span></span>
                {p.restorable ? (
                  <form action={quickAction}>
                    <input type="hidden" name="what" value="restore_product" />
                    <input type="hidden" name="product_id" value={p.id} />
                    <button className="font-semibold text-accent underline">Bring back</button>
                  </form>
                ) : <span className="text-ink/60">Over 30 days</span>}
              </li>
            ))}
            {!binned.length && <li className="py-2 text-ink/60">Empty.</li>}
          </ul>
        </section>

        <section className="card space-y-3">
          <h2 className="heading">Emails and text messages</h2>
          <p className="text-sm">Email: <b className={mailReady() ? "text-leaf" : "text-maize"}>{mailReady() ? "set up" : "not set up"}</b></p>
          <p className="text-sm text-ink/75">
            Until email is set up, the morning summary, scheduled reports and password links appear in Alerts instead. To turn on email, the site needs a Resend account key (RESEND_API_KEY) and a sending address (MAIL_FROM). Messages to customers open WhatsApp on the staff member&rsquo;s phone with the text ready, so no paid text service is needed.
          </p>
        </section>
      </div>
    </div>
  );
}
