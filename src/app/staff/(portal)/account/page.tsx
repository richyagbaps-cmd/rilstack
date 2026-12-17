import { MIN_PASSWORD } from "../../../../lib/passwords.ts";
import { requireUser } from "../../../../lib/session.ts";
import { changePassword } from "../../actions.ts";
import { ActionForm } from "../../forms.tsx";
import { Text } from "../../order-forms.tsx";

export default async function Account() {
  const user = await requireUser();
  return (
    <div className="max-w-md">
      <h1 className="title">Your account</h1>
      <p className="mb-6 mt-2 text-ink/75">{user.email}</p>
      <div className="card">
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
    </div>
  );
}
