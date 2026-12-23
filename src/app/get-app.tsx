"use client";

import { useEffect, useState } from "react";

// The staff app is this website, installed on the device. Phones and computers that can install it
// in one tap get that; the rest get short steps for their device.

type Device = "iphone" | "android" | "computer";
type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const STEPS: Record<Device, { name: string; steps: string[] }> = {
  iphone: {
    name: "iPhone or iPad",
    steps: ["Open this page in Safari.", "Tap the Share button (the square with an arrow pointing up).", "Scroll down and tap Add to Home Screen.", "Tap Add. Rick Staff is now on your home screen."],
  },
  android: {
    name: "Android",
    steps: ["Open this page in Chrome.", "Tap the menu (three dots, top right).", "Tap Install app, or Add to Home screen.", "Tap Install. Rick Staff is now with your other apps."],
  },
  computer: {
    name: "Windows or Mac computer",
    steps: [
      "Open this page in Chrome or Microsoft Edge.",
      "Click the install icon at the right end of the address bar, or open the browser menu and choose Install.",
      "Click Install. Rick Staff opens in its own window and gets a desktop and Start menu icon.",
      "On a Mac with Safari: File, then Add to Dock.",
    ],
  },
};

function detect(): Device {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iphone";
  if (/Android/.test(ua)) return "android";
  return "computer";
}

export function GetApp({ tone = "light", open: startOpen = false }: { tone?: "light" | "dark" | "link"; open?: boolean }) {
  const [device, setDevice] = useState<Device>("computer");
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [open, setOpen] = useState(startOpen);

  useEffect(() => {
    setDevice(detect());
    setInstalled(window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);
    navigator.serviceWorker?.register("/staff-sw.js").catch(() => {});
    const keep = (event: Event) => {
      event.preventDefault();
      setPrompt(event as Prompt);
    };
    const done = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", keep);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", keep);
      window.removeEventListener("appinstalled", done);
    };
  }, []);

  if (installed) {
    return <p className={`text-sm ${tone === "dark" ? "text-white/80" : "soft"}`}>The staff app is installed on this device.</p>;
  }

  const install = async () => {
    if (prompt) {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      setPrompt(null);
      if (outcome === "accepted") return setInstalled(true);
    }
    setOpen(true);
  };

  const others = (Object.keys(STEPS) as Device[]).filter((d) => d !== device);
  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center gap-2 text-sm font-semibold ${tone === "link" ? "text-accent hover:underline" : `rounded-full px-4 py-2.5 ${tone === "dark" ? "bg-surface text-ink hover:bg-white/90" : "bg-brand text-onbrand hover:opacity-90"}`}`}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 3v12m0 0l-4-4m4 4l4-4M5 21h14" />
        </svg>
        Download the staff app
      </button>
      {open && (
        <div className={`rounded-xl p-5 text-left text-sm ${tone === "dark" ? "bg-white/10 text-white" : "border border-line bg-surface text-ink"}`}>
          <Steps device={device} here />
          <details className="mt-4">
            <summary className={`cursor-pointer font-medium ${tone === "dark" ? "text-white/80" : "text-accent"}`}>On another kind of device</summary>
            <div className="mt-3 space-y-4">
              {others.map((d) => (
                <Steps key={d} device={d} />
              ))}
            </div>
          </details>
          <p className={`mt-4 text-xs ${tone === "dark" ? "text-white/70" : "soft"}`}>
            The app needs the internet and opens at the staff login. Nothing from the company is stored on the device.
          </p>
        </div>
      )}
    </div>
  );
}

function Steps({ device, here = false }: { device: Device; here?: boolean }) {
  const { name, steps } = STEPS[device];
  return (
    <div>
      <p className="font-semibold">{here ? `${name} (this device)` : name}</p>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
    </div>
  );
}
