import Link from "next/link";
import { Sticker } from "./stickers.tsx";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-sky px-6 py-16 text-center">
      <div className="scene w-48">
        <div className="hop">
          <Sticker name="yam" />
        </div>
      </div>
      <h1 className="headline mt-8">Page not found</h1>
      <p className="mt-4 text-xl">This page doesn&apos;t exist or has been removed.</p>
      <Link href="/" className="btn mt-8 bg-ink text-white">
        Go to the home page
      </Link>
    </main>
  );
}
