import type { CSSProperties } from "react";
import Image from "next/image";
import { ROLES } from "../../../lib/rules.ts";
import { isTestMode } from "../../../lib/test-mode.ts";
import { Sticker, type Character } from "../../stickers.tsx";
import { login } from "../actions.ts";
import { ActionForm, field } from "../forms.tsx";
import { Text } from "../order-forms.tsx";

const CAST: Character[] = ["yam", "corn", "tomato", "sack", "onion"];

export default function Login() {
  const test = isTestMode();
  return (
    <main className="flex min-h-screen flex-col overflow-hidden bg-maize">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="rounded-[2.5rem] bg-white p-7 sm:p-9">
          <Image src="/images/rick-investments-logo.png" alt="Rick Investments Limited" width={871} height={900} className="mx-auto h-auto w-28" priority />
          <h1 className="mb-6 mt-5 text-center font-fat text-4xl">Staff login</h1>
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
            <p className="soft mt-6 text-center text-sm">Forgotten your password? Ask the director to set a new one.</p>
          )}
        </div>
      </div>
      <div className="scene -mb-5 flex items-end justify-center">
        {CAST.map((name, i) => (
          <div key={name} className="hop -mx-1 w-1/5 max-w-[10rem]" style={{ "--n": i } as CSSProperties}>
            <Sticker name={name} />
          </div>
        ))}
      </div>
    </main>
  );
}
