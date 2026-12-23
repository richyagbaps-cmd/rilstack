import Image from "next/image";
import { GetApp } from "../../get-app.tsx";
import { ROLES } from "../../../lib/rules.ts";
import { isTestMode } from "../../../lib/test-mode.ts";
import { login } from "../actions.ts";
import { ActionForm, field } from "../forms.tsx";
import { Text } from "../order-forms.tsx";

export default function Login() {
  const test = isTestMode();
  return (
    <main className="flex min-h-screen flex-col bg-black">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="rounded-[18px] border border-white/[0.12] bg-surface p-8">
          <Image src="/images/rick-investments-logo-white.png" alt="Rick Investments Limited" width={116} height={120} className="mx-auto h-28 w-auto" priority />
          <h1 className="mb-7 mt-8 text-center text-[2.125rem] font-semibold leading-tight tracking-tight">Staff</h1>
          <ActionForm action={login} submit="Log in" wide>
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
            <p className="mt-5 text-center text-sm">
              <a href="/staff/forgot" className="text-accent hover:underline">Forgot password?</a>
            </p>
          )}
          <div className="mt-6 border-t border-white/10 pt-5 text-center text-sm">
            <GetApp tone="link" />
          </div>
        </div>
      </div>
    </main>
  );
}
