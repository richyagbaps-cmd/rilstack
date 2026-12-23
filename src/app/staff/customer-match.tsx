"use client";

import { useEffect, useState } from "react";
import { findCustomers } from "./more-actions.ts";
import { field } from "./forms.tsx";

type Match = { id: string; name: string; phone: string; same: boolean; notes: string };

/** Name and phone for an order. A customer already on record is shown, so the same person is not entered twice. */
export function CustomerMatch({ name: firstName = "", phone: firstPhone = "" }: { name?: string; phone?: string }) {
  const [name, setName] = useState(firstName);
  const [phone, setPhone] = useState(firstPhone);
  const [matches, setMatches] = useState<Match[]>([]);
  const [chosen, setChosen] = useState("");

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setMatches(await findCustomers(phone, name));
      } catch {
        setMatches([]);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [name, phone]);

  const shown = matches.filter((m) => m.id !== chosen && !(m.same && m.name.toLowerCase() === name.trim().toLowerCase()));
  const exact = matches.find((m) => m.same);
  return (
    <div className="space-y-3">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Customer name
          <input className={field} name="customer_name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        </label>
        <label className="block text-sm font-medium">
          Customer phone
          <input className={field} name="customer_phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" />
        </label>
      </div>
      {exact && exact.notes && <p className="rounded-lg border border-maize/40 bg-note px-4 py-2 text-sm"><b>Note on {exact.name}:</b> {exact.notes}</p>}
      {shown.length > 0 && (
        <div className="rounded-lg border border-accent/40 bg-accent/10 p-3 text-sm">
          <p className="font-semibold">{shown.some((m) => m.same) ? "This phone number is already a customer:" : "Is it one of these customers?"}</p>
          <ul className="mt-2 space-y-1.5">
            {shown.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{m.name}, {m.phone}</span>
                <button type="button" className="font-semibold text-accent underline" onClick={() => { setName(m.name); setPhone(m.phone); setChosen(m.id); }}>
                  Use this customer
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
