"use client";

import { useEffect, useState } from "react";
import { GetApp } from "../get-app.tsx";
import { removePush, savePush, testPush } from "./push-actions.ts";

type State = "checking" | "unsupported" | "needs-install" | "blocked" | "off" | "on";

const key = (base64: string) => {
  const raw = atob((base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** The staff app's helper; registering it again is harmless and replaces any older one. */
const worker = () => navigator.serviceWorker.register("/staff-sw.js");

/** Turns alerts on for this phone or computer, so a new order reaches you even when the app is closed. */
export function AlertsOnDevice({ publicKey, compact }: { publicKey: string; compact?: boolean }) {
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    (async () => {
      const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
      const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        return setState(iphone && !installed ? "needs-install" : "unsupported");
      }
      if (Notification.permission === "denied") return setState("blocked");
      const sub = await (await worker()).pushManager.getSubscription();
      setState(sub ? "on" : "off");
      // Keep the server's copy current, in case the browser renewed it.
      if (sub) await savePush(sub.toJSON());
    })().catch(() => setState("unsupported"));
  }, []);

  const turnOn = async () => {
    setBusy(true);
    setNote("");
    try {
      if ((await Notification.requestPermission()) !== "granted") return setState("blocked");
      const reg = await worker();
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(publicKey) }));
      const saved = await savePush(sub.toJSON());
      if (!saved.ok) throw new Error();
      setState("on");
      await testPush();
      setNote("A test alert is on its way.");
    } catch {
      setNote("Alerts could not be turned on here. Try again, or use Chrome, Edge or the installed app.");
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    try {
      const sub = await (await worker()).pushManager.getSubscription();
      if (sub) {
        await removePush(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
      setNote("");
    } finally {
      setBusy(false);
    }
  };

  if (!publicKey || state === "checking") return null;
  if (compact && state === "on") return null;
  const text = {
    unsupported: "This browser cannot show alerts. Use Chrome or Edge, or install the app.",
    "needs-install": "On iPhone and iPad, install the app first (Share, then Add to Home Screen), open it from your home screen, and turn alerts on there.",
    blocked: "Alerts are blocked for this site. Allow notifications for rilstack.xyz in your browser or phone settings, then reload.",
    off: "Get a notification on this device the moment a new order comes in, even when the app is closed.",
    on: "Alerts are on for this device. New orders and anything waiting for you will show as notifications.",
  }[state];
  return (
    <div className="space-y-3">
      <p className="text-sm soft">{text}</p>
      <div className="flex flex-wrap gap-3">
        {state === "off" && (
          <button type="button" onClick={turnOn} disabled={busy} className="rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-onbrand disabled:opacity-60">
            {busy ? "Turning on…" : "Turn on alerts"}
          </button>
        )}
        {state === "on" && (
          <>
            <button type="button" onClick={async () => { await testPush(); setNote("A test alert is on its way."); }} className="chip">Send a test alert</button>
            <button type="button" onClick={turnOff} disabled={busy} className="chip">Turn off on this device</button>
          </>
        )}
      </div>
      {note && <p className="text-sm" role="status">{note}</p>}
    </div>
  );
}

/** The dashboard card: get the app, and turn on alerts. It disappears once both are done on this device. */
export function DeviceSetup({ publicKey }: { publicKey: string }) {
  const [done, setDone] = useState(true);
  useEffect(() => {
    (async () => {
      const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      const sub = "serviceWorker" in navigator && "PushManager" in window
        ? await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription()
        : null;
      setDone(installed && !!sub);
    })().catch(() => setDone(false));
  }, []);
  if (done) return null;
  return (
    <section className="card">
      <h2 className="heading">Get the app and order alerts</h2>
      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <div>
          <p className="mb-3 text-sm font-semibold">Install Rick Staff</p>
          <GetApp tone="light" />
        </div>
        {publicKey && (
          <div>
            <p className="mb-3 text-sm font-semibold">Alerts on this device</p>
            <AlertsOnDevice publicKey={publicKey} />
          </div>
        )}
      </div>
    </section>
  );
}
