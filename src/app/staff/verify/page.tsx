import qrcode from "qrcode-generator";
import { newSetup } from "../../../lib/codes.ts";
import { requirePending, saveSetup } from "../../../lib/session.ts";
import { logout, setUpCode, verifyCode } from "../actions.ts";
import { ActionForm } from "../forms.tsx";
import { Text } from "../order-forms.tsx";

function picture(secret: string, email: string) {
  const issuer = encodeURIComponent("Rick Investments");
  const qr = qrcode(0, "M");
  qr.addData(`otpauth://totp/${issuer}:${encodeURIComponent(email)}?secret=${secret}&issuer=${issuer}`);
  qr.make();
  return qr.createDataURL(5, 20);
}

export default async function Verify() {
  const user = await requirePending();
  const setup = user.enrolled ? null : (user.setup ?? (await saveSetup(newSetup())));
  return (
    <main className="min-h-screen bg-sky px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-lg rounded-[2.5rem] bg-white p-7 sm:p-10">
      {setup ? (
        <>
          <h1 className="title">Protect your account</h1>
          <p className="mt-2 text-ink/75">
            From now on you log in with your password and a code from your phone. You set this up once.
          </p>
          <ol className="mt-8 list-decimal space-y-8 pl-5">
            <li>
              Install <strong>Google Authenticator</strong> or <strong>Microsoft Authenticator</strong> on
              your phone, then use it to scan this picture.
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={picture(setup.secret, user.email)} alt="Code to scan with your phone" className="mt-3" />
              <details className="mt-2 text-sm">
                <summary className="more">Cannot scan it?</summary>
                <p className="mt-2">In the app, choose to enter a setup key and type this:</p>
                <p className="mt-1 break-all font-mono">{setup.secret.replace(/(.{4})(?=.)/g, "$1 ")}</p>
              </details>
            </li>
            <li>
              Write these recovery codes on paper and keep them somewhere safe. If you lose your phone, each
              one lets you in once. They are not shown again.
              <ul className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm">
                {setup.recovery.map((code) => (
                  <li key={code}>{code}</li>
                ))}
              </ul>
            </li>
            <li>
              Enter the six-digit code your phone shows now.
              <div className="mt-3">
                <ActionForm action={setUpCode} submit="Finish">
                  <Text label="Code" name="code" autoComplete="one-time-code" />
                </ActionForm>
              </div>
            </li>
          </ol>
        </>
      ) : (
        <>
          <h1 className="title mb-6">Enter your code</h1>
          <ActionForm action={verifyCode} submit="Continue">
            <Text
              label="Six-digit code from your phone"
              name="code"
              autoComplete="one-time-code"
              hint="Lost your phone? Enter one of your recovery codes."
            />
          </ActionForm>
        </>
      )}
      <form action={logout} className="mt-8 text-sm">
        <button className="underline">Cancel and go back to login</button>
      </form>
      </div>
    </main>
  );
}
