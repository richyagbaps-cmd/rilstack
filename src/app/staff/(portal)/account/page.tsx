import { MIN_PASSWORD } from "../../../../lib/passwords.ts";
import { requireUser } from "../../../../lib/session.ts";
import { changePassword } from "../../actions.ts";
import { ActionForm } from "../../forms.tsx";
import { Text } from "../../order-forms.tsx";

export default async function Account() {
  const user = await requireUser();
  return (
    <div className="max-w-md">
      <h1 className="font-slab text-2xl font-bold">Your account</h1>
      <p className="mb-6 mt-2 text-slate-600">{user.email}</p>
      <ActionForm action={changePassword} submit="Change password">
        <Text label="Current password" name="password" type="password" autoComplete="current-password" />
        <Text
          label="New password"
          name="new_password"
          type="password"
          autoComplete="new-password"
          hint={`At least ${MIN_PASSWORD} characters. Four unrelated words work well.`}
        />
      </ActionForm>
    </div>
  );
}
