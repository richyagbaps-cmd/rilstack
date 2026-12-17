import { redirect } from "next/navigation";
import { MIN_PASSWORD } from "../../../lib/passwords.ts";
import { requireVerified } from "../../../lib/session.ts";
import { changePassword } from "../actions.ts";
import { ActionForm } from "../forms.tsx";
import { Text } from "../order-forms.tsx";

export default async function ChoosePassword() {
  const user = await requireVerified();
  if (!user.must_change) redirect("/staff");
  return (
    <main className="mx-auto max-w-sm px-5 py-16">
      <h1 className="font-slab text-2xl font-bold">Choose your own password</h1>
      <p className="mb-6 mt-2 text-slate-600">Replace the temporary one you were given, so only you know it.</p>
      <ActionForm action={changePassword} submit="Save password">
        <Text label="Temporary password" name="password" type="password" autoComplete="current-password" />
        <Text
          label="New password"
          name="new_password"
          type="password"
          autoComplete="new-password"
          hint={`At least ${MIN_PASSWORD} characters. Four unrelated words work well.`}
        />
      </ActionForm>
    </main>
  );
}
