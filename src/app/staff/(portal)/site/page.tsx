import { redirect } from "next/navigation";
import { has } from "../../../../lib/rules.ts";
import { requireUser } from "../../../../lib/session.ts";
import { getSite } from "../../../site-content.ts";
import { siteAction } from "../../actions.ts";
import { ActionForm, field } from "../../forms.tsx";
import { Text } from "../../order-forms.tsx";

function Long({ label, name, value, rows, hint }: { label: string; name: string; value: string; rows: number; hint?: string }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <textarea className={field} name={name} rows={rows} defaultValue={value} />
      {hint && <span className="mt-1 block font-normal text-ink/75">{hint}</span>}
    </label>
  );
}

export default async function SiteContent() {
  if (!has(await requireUser(), "director")) redirect("/staff");
  const site = await getSite();
  return (
    <div className="max-w-2xl">
      <h1 className="title">Website content</h1>
      <p className="mb-6 mt-2 text-ink/75">
        Anyone can read this. Products are chosen on the Products page.
      </p>
      <div className="card">
      <ActionForm key={JSON.stringify(site)} action={siteAction} submit="Save and publish">
        <Long label="Introduction on the front page" name="intro" rows={3} value={site.intro} />
        <Long
          label="What we do"
          name="services"
          rows={7}
          value={site.services.map((s) => `${s.title}: ${s.text}`).join("\n")}
          hint="One on each line: the name, a colon, then a short description."
        />
        <Long label="About the company" name="about" rows={7} value={site.about} />
        <Long label="Phone numbers" name="hotlines" rows={3} value={site.hotlines.join("\n")} hint="One on each line." />
        <Text label="WhatsApp number" name="whatsapp" value={site.whatsapp} hint="Every WhatsApp button on the website chats with this number." />
        <Long label="Opening hours (optional)" name="hours" rows={2} value={site.hours} hint="Write it like: Mon-Sat 8:00-18:00. The website then shows Open or Closed." />
        <Text label="Address" name="address" value={site.address} />
        <Text label="Email" name="email" type="email" value={site.email} />
      </ActionForm>
      </div>
    </div>
  );
}
