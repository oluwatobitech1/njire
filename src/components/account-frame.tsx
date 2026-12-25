import Link from "next/link";
import type { ReactNode } from "react";
import { Conversation } from "./conversation";

/** Used while signing up, signing in and creating a business. */
export function AccountFrame({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <main className="bg-surface px-5 py-8 sm:px-10">
        <Link href="/" className="font-display text-2xl font-bold text-brand">
          Njire
        </Link>
        <div className="mx-auto mt-10 max-w-sm lg:mt-20">{children}</div>
      </main>
      <aside className="hidden items-center bg-forest px-12 lg:flex">
        <div className="mx-auto w-full max-w-md">
          <Conversation />
        </div>
      </aside>
    </div>
  );
}
