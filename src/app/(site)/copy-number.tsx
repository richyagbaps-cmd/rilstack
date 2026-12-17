"use client";

import { useState } from "react";
import { burstFrom } from "../burst.ts";

export function CopyNumber({ number }: { number: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn bg-ink text-white"
      onClick={async (event) => {
        const button = event.currentTarget;
        try {
          await navigator.clipboard.writeText(number);
        } catch {
          return; // The number is on the screen to copy by hand.
        }
        burstFrom(button);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }}
    >
      <span role="status">{copied ? "Copied" : "Copy number"}</span>
    </button>
  );
}
