import type { Metadata } from "next";
import { COMPANY } from "../../company";

export const metadata: Metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <article className="mx-auto max-w-2xl px-6 pb-20 pt-16 leading-relaxed text-ink/85 [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-ink [&_p]:mt-3">
      <h1 className="headline text-ink">Privacy policy</h1>
      <p>Last updated: December 23, 2026</p>

      <h2>Who we are</h2>
      <p>
        {COMPANY.name} (RC {COMPANY.rc}) is a company registered in Nigeria. In
        this policy, &quot;we&quot; means {COMPANY.name}.
      </p>

      <h2>What we collect</h2>
      <p>
        Customers cannot open accounts on this website. If you email, call or
        WhatsApp us, we receive your contact details and whatever you choose to
        tell us. We use them to reply to you. WhatsApp messages also pass
        through WhatsApp, which is run by Meta under its own privacy policy.
      </p>
      <p>
        When you place an order on this website or with our staff, we record your name, phone
        number, delivery address, what you ordered and how you paid. We use this
        to fulfil the order and keep our accounts.
      </p>
      <p>
        Our hosting provider, Vercel, processes technical information such as
        your IP address and browser type to deliver the website, and gives us
        visitor statistics. We do not use advertising cookies.
      </p>

      <h2>Former customers</h2>
      <p>
        If you held an online account with us, we may still hold your account,
        identity and transaction records. We keep financial records for at least
        6 years. You can ask us what we hold about you.
      </p>

      <h2>Sharing</h2>
      <p>
        We do not sell personal data. We share it only with providers who help
        us run our services, or when the law requires it.
      </p>

      <h2>Your rights</h2>
      <p>
        Under the Nigeria Data Protection Act 2023, you can ask to see, correct
        or delete your personal data, or object to how we use it. Some records
        must be kept by law. You can also complain to the Nigeria Data
        Protection Commission.
      </p>

      <h2>Contact</h2>
      <p>
        {COMPANY.email}
        <br />
        {COMPANY.phone}
        <br />
        {COMPANY.address}
      </p>
    </article>
  );
}
