"use client";

import { useState } from "react";

export function CopyNumber({ number }: { number: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn border border-ink/30 !py-2 text-sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(number);
        } catch {
          return; // The number is on the screen to copy by hand.
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }}
    >
      <span role="status">{copied ? "Copied" : "Copy number"}</span>
    </button>
  );
}
