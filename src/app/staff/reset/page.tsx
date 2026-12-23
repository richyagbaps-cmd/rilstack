import Link from "next/link";
import { MIN_PASSWORD } from "../../../lib/passwords.ts";
import { resetPassword } from "../more-actions.ts";
import { ActionForm } from "../forms.tsx";
import { Text } from "../order-forms.tsx";

export const metadata = { title: "Choose a new password" };

export default async function Reset({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  return (
    <main className="flex min-h-screen flex-col bg-canvas">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="rounded-[18px] border border-white/[0.12] bg-surface p-8">
          <h1 className="title">Choose a new password</h1>
          <div className="mt-6">
            <ActionForm action={resetPassword} hidden={{ token }} submit="Save the new password" wide>
              <Text label="New password" name="new_password" type="password" autoComplete="new-password" hint={`At least ${MIN_PASSWORD} characters. Four unrelated words work well. Not one of your last five.`} />
            </ActionForm>
          </div>
          <p className="mt-6 text-center text-sm"><Link href="/staff/login" className="underline">Go to login</Link></p>
        </div>
      </div>
    </main>
  );
}
