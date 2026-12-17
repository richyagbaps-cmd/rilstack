import type { Metadata } from "next";
import { COMPANY } from "../../company";

export const metadata: Metadata = { title: "Terms" };

export default function Terms() {
  return (
    <article className="mx-auto max-w-2xl px-6 pb-20 pt-32 leading-relaxed text-ink/85 [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-ink [&_p]:mt-3">
      <h1 className="headline text-ink">Website terms</h1>
      <p>Last updated: December 17, 2026</p>

      <h2>About this website</h2>
      <p>
        This website is run by {COMPANY.name} (RC {COMPANY.rc}), a company
        registered in Nigeria. It gives general information about the company
        and how to contact us.
      </p>

      <h2>Information only</h2>
      <p>
        Nothing on this website is financial, investment or legal advice. You cannot open an account or make a
        payment here.
      </p>

      <h2>Orders and prices</h2>
      <p>
        An order placed here is a request. It becomes final only when we call
        you and confirm the goods, the total and the delivery. Prices can
        change until then. Do not pay before we confirm.
      </p>

      <h2>Former customers</h2>
      <p>
        Our online accounts have closed. This does not affect any money we owe
        you or any rights you already have. If you held an account with us,
        contact us using the details below.
      </p>

      <h2>Our content</h2>
      <p>
        The company name, logo and content on this website belong to{" "}
        {COMPANY.name}. Please ask us before using them.
      </p>

      <h2>Governing law</h2>
      <p>These terms are governed by the laws of Nigeria.</p>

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
