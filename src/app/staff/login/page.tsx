import Image from "next/image";
import { ROLES } from "../../../lib/rules.ts";
import { isTestMode } from "../../../lib/test-mode.ts";
import { login } from "../actions.ts";
import { ActionForm, field } from "../forms.tsx";
import { Text } from "../order-forms.tsx";

export default function Login() {
  const test = isTestMode();
  return (
    <main className="mx-auto max-w-sm px-5 py-16">
      <Image src="/images/rick-investments-logo.png" alt="Rick Investments Limited" width={116} height={120} priority />
      <h1 className="mb-6 mt-6 text-2xl font-bold">Staff login</h1>
      <ActionForm action={login} submit="Log in">
        {test ? (
          <>
            <label className="block text-sm font-medium">
              Open as
              <select className={field} name="role" defaultValue="director">
                {Object.entries(ROLES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <Text label="Access code" name="password" type="password" />
          </>
        ) : (
          <>
            <Text label="Email" name="email" type="email" autoComplete="username" />
            <Text label="Password" name="password" type="password" autoComplete="current-password" />
          </>
        )}
      </ActionForm>
      {!test && (
        <p className="mt-6 text-sm text-slate-600">
          Forgotten your password? Ask the director to set a new one.
        </p>
      )}
    </main>
  );
}
