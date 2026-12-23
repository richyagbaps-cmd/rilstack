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
    <main className="flex min-h-screen flex-col bg-canvas">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="card !p-7 sm:!p-9">
          <Image src="/images/rick-investments-logo.png" alt="Rick Investments Limited" width={871} height={900} className="mx-auto h-auto w-24 rounded-2xl bg-white p-2 shadow-lg shadow-violet-900/40 ring-1 ring-white/10" priority />
          <h1 className="mb-6 mt-5 title text-center">Staff login</h1>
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
            <p className="soft mt-6 text-center text-sm">Forgotten your password? <a href="/staff/forgot" className="font-semibold text-accent underline">Get a link by email</a>, or ask the director to set a new one.</p>
          )}
        </div>
        <div className="mt-6 text-center">
          <GetApp />
        </div>
      </div>
    </main>
  );
}
