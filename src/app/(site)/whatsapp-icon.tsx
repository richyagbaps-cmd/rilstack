const CHAT = "M12 3 a9 9 0 0 0 -7.8 13.5 L3 21 l4.6 -1.2 A9 9 0 1 0 12 3Z M8.8 7.8 c.3 -.3 .8 -.3 1 .1 l.9 1.8 c.1 .3 0 .6 -.2 .8 l-.6 .6 c.6 1.3 1.6 2.3 2.9 2.9 l.6 -.6 c.2 -.2 .5 -.3 .8 -.2 l1.8 .9 c.4 .2 .4 .7 .1 1 l-.8 .8 c-.6 .6 -1.6 .7 -2.4 .3 c-2.2 -1.1 -3.9 -2.8 -5 -5 c-.4 -.8 -.3 -1.8 .3 -2.4Z";

/** The chat-bubble mark used on every WhatsApp button. */
export function WhatsAppIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={CHAT} />
    </svg>
  );
}
