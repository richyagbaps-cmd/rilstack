import Link from "next/link";
import { forgotPassword } from "../more-actions.ts";
import { ActionForm } from "../forms.tsx";
import { Text } from "../order-forms.tsx";

export const metadata = { title: "Forgotten password" };

export default function Forgot() {
  return (
    <main className="flex min-h-screen flex-col bg-canvas">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="rounded-[18px] border border-white/[0.12] bg-surface p-8">
          <h1 className="title">Forgotten password</h1>
          <p className="mb-6 mt-2 text-ink/75">We will email a link to choose a new password. It works once, for 30 minutes. You still need the code from your phone to log in.</p>
          <ActionForm action={forgotPassword} submit="Email me a link" wide>
            <Text label="Your work email" name="email" type="email" autoComplete="username" />
          </ActionForm>
          <p className="mt-6 text-center text-sm"><Link href="/staff/login" className="underline">Back to login</Link></p>
        </div>
      </div>
    </main>
  );
}
