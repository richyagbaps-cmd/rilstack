import type { Metadata } from "next";
import { COMPANY } from "../../company";

export const metadata: Metadata = { title: "Terms" };

export default function Terms() {
  return (
    <article className="mx-auto max-w-2xl px-6 py-16 leading-relaxed text-slate-700 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-[#1b2f4b] [&_p]:mt-3">
      <h1 className="text-3xl font-bold text-[#1b2f4b]">Website terms</h1>
      <p>Last updated: December 15, 2026</p>

      <h2>About this website</h2>
      <p>
        This website is run by {COMPANY.name} (RC {COMPANY.rc}), a company
        registered in Nigeria. It gives general information about the company
        and how to contact us.
      </p>

      <h2>Information only</h2>
      <p>
        Nothing on this website is financial, investment or legal advice, or an
        offer to buy or sell anything. You cannot open an account or make a
        payment here.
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
