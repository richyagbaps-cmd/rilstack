/** Line drawings on a 24 by 24 grid. */
export const ICONS: Record<string, string> = {
  "/staff": "M4 13 L8 5 H16 L20 13 V19 H4Z M4 13 H9 L10.5 15.5 H13.5 L15 13 H20",
  "/staff/orders/new": "M12 5 V19 M5 12 H19",
  "/staff/orders": "M6 4 H18 V20 L15 18 L12 20 L9 18 L6 20Z M9.5 9 H14.5 M9.5 13 H14.5",
  "/staff/finance/assistant": "M12 3 L13.8 8.6 L19.5 10.5 L13.8 12.4 L12 18 L10.2 12.4 L4.5 10.5 L10.2 8.6Z M18.5 15.5 L19.2 17.3 L21 18 L19.2 18.7 L18.5 20.5 L17.8 18.7 L16 18 L17.8 17.3Z",
  "/staff/finance": "M4 20 V12 M10 20 V5 M16 20 V9 M21 20 H3",
  "/staff/reports": "M4 4 V20 H20 M7.5 15 L11.5 10.5 L14.5 13 L20 6.5",
  "/staff/commission": "M12 3.5 a8.5 8.5 0 1 0 .01 0Z M9 16 V8.5 L15 15.5 V8 M7.5 11 H16.5 M7.5 13.2 H16.5",
  "/staff/products": "M4 8 L12 4 L20 8 V16 L12 20 L4 16Z M4 8 L12 12 L20 8 M12 12 V20",
  "/staff/stock": "M3 20 H21 M5 20 V11 H11 V20 M13 20 V6 H19 V20 M5 15 H11 M13 10.5 H19 M13 15 H19",
  "/staff/team": "M9 11 a3.5 3.5 0 1 0 0 -7 a3.5 3.5 0 0 0 0 7Z M3 20 C3 14.5 15 14.5 15 20 M16 4.5 a3.5 3.5 0 0 1 0 6.5 M18 15 C20.5 16 21 18 21 20",
  "/staff/audit": "M12 7 V12 L15.5 14 M12 3.5 a8.5 8.5 0 1 0 .01 0Z",
  "/staff/customers": "M8 11 a3 3 0 1 0 0 -6 a3 3 0 0 0 0 6Z M3 19 C3 14.5 13 14.5 13 19 M14 6 H21 M14 10 H21 M16 14 H21",
  "/staff/alerts": "M6 17 V11 a6 6 0 0 1 12 0 V17 L19.5 18.5 H4.5Z M10 21 H14",
  "/staff/settings": "M12 9 a3 3 0 1 0 0 6 a3 3 0 0 0 0 -6Z M12 2.5 V5 M12 19 V21.5 M2.5 12 H5 M19 12 H21.5 M5.3 5.3 L7 7 M17 17 L18.7 18.7 M5.3 18.7 L7 17 M17 7 L18.7 5.3",
  "/staff/site": "M12 3.5 a8.5 8.5 0 1 0 .01 0Z M3.5 12 H20.5 M12 3.5 C7.5 8 7.5 16 12 20.5 C16.5 16 16.5 8 12 3.5",
  bill: "M6 3 H15 L19 7 V21 H6Z M14.5 3 V7.5 H19 M9.5 12 H15.5 M9.5 16 H13.5",
  journal: "M5 4 H19 V20 H5Z M9 4 V20 M12.5 9 H16 M12.5 13 H16",
  bank: "M4 9 L12 4 L20 9Z M6 12 V17 M10 12 V17 M14 12 V17 M18 12 V17 M4 20 H20",
  records: "M4 5 H20 V9 H4Z M5.5 9 V20 H18.5 V9 M12 11.5 V17 M9.5 14.5 L12 17 L14.5 14.5",
};

export function Icon({ name, className = "h-5 w-5" }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** A person or company by their first letters. */
export function Initials({ name, className = "h-10 w-10 text-sm" }: { name: string; className?: string }) {
  const words = name.trim().split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w));
  const letters = words.slice(0, 2).map((w) => [...w][0].toUpperCase()).join("") || "?";
  return (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-lg bg-sky font-bold text-ink ${className}`}>
      {letters}
    </span>
  );
}
