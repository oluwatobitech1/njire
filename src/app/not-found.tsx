import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-6 py-24">
      <h1 className="font-display text-3xl font-semibold">We could not find that page</h1>
      <p className="mt-3 text-muted">It may have moved, or you may not have access to it.</p>
      <Link href="/start" className="mt-6 inline-block text-brand underline underline-offset-2">
        Go to your business
      </Link>
    </main>
  );
}
