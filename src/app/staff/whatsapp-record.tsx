"use client";

import { useEffect, useRef, useState } from "react";
import { markWhatsAppSent } from "./whatsapp-actions.ts";

/** Opens WhatsApp with the order already typed, and notes in the order's history that a copy was sent. */
export function WhatsAppRecord({ orderId, href, sent, open }: { orderId: string; href: string; sent: string | null; open?: boolean }) {
  const [done, setDone] = useState(sent);
  const started = useRef(false);
  // Just placed: go straight to WhatsApp with the order typed. The person only has to press Send.
  useEffect(() => {
    if (!open || sent || started.current) return;
    started.current = true;
    setDone("just now");
    history.replaceState(null, "", location.pathname);
    markWhatsAppSent(orderId).catch(() => {}).finally(() => location.assign(href));
  }, [open, sent, orderId, href]);
  return (
    <section className={`card ${done ? "" : "border-accent/50"}`}>
      <h2 className="heading">WhatsApp record</h2>
      <p className="soft mt-1 text-sm">
        {done ? `A copy was sent to the company WhatsApp: ${done}.` : "This order has not been sent to the company WhatsApp yet. Send a copy for the records."}
      </p>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => {
          setDone("just now");
          markWhatsAppSent(orderId).catch(() => {});
        }}
        className={`mt-4 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold ${done ? "chip" : "bg-brand text-onbrand"}`}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
          <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.4-.3Z" />
        </svg>
        {done ? "Send again" : "Send to WhatsApp"}
      </a>
    </section>
  );
}
