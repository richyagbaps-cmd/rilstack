import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-6 py-24">
      <h1 className="font-slab text-4xl font-bold">Page not found</h1>
      <p className="mt-4 text-slate-600">
        This page doesn&apos;t exist or has been removed.
      </p>
      <Link href="/" className="mt-8 inline-block font-semibold underline">
        Go to the home page
      </Link>
    </div>
  );
}
