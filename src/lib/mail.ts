// Email goes out through Resend when the live site has RESEND_API_KEY and MAIL_FROM set.
// Without them nothing is sent, and everything that would be emailed is shown in the app instead.

export const mailReady = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

export async function sendMail(to: string | string[], subject: string, body: string): Promise<boolean> {
  if (!mailReady()) return false;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to].flat(), subject, text: body }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) console.error("Email not sent:", response.status);
  return response.ok;
}
