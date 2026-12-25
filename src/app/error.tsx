"use client";

import { buttonClass } from "@/components/styles";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-md px-6 py-24">
      <h1 className="font-display text-3xl font-semibold">Something went wrong</h1>
      <p className="mt-3 text-muted">Your last change may not have been saved. Try again, and check it.</p>
      <button type="button" onClick={reset} className={`${buttonClass} mt-6`}>
        Try again
      </button>
    </main>
  );
}
