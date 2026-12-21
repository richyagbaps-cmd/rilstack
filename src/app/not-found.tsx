import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center desk bg-[#f7f6f9] px-6 py-16 text-center">
      <h1 className="headline">Page not found</h1>
      <p className="soft mt-3 text-lg">This page doesn&apos;t exist or has been removed.</p>
      <Link href="/" className="btn mt-8 bg-ink text-white">
        Go to the home page
      </Link>
    </main>
  );
}
