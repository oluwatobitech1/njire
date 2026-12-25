"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function Nav({ base, business }: { base: string; business: string }) {
  const path = usePathname();
  const router = useRouter();
  const links = [
    ["Setup", ""],
    ["Products", "/products"],
    ["Business", "/settings/business"],
    ["Delivery", "/settings/delivery"],
    ["People", "/settings/people"],
    ["Money rules", "/settings/money"],
  ];
  return (
    <header className="border-b border-line bg-white md:flex md:w-60 md:shrink-0 md:flex-col md:border-r md:border-b-0">
      <div className="flex items-baseline justify-between px-5 pt-5 md:block">
        <p className="font-display text-xl font-bold text-brand">Njire</p>
        <p className="truncate pl-4 text-muted md:mt-1 md:pl-0">{business}</p>
      </div>
      <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 py-3 md:mt-4 md:flex-col">
        {links.map(([label, href]) => {
          const active = href ? path.startsWith(base + href) : path === base;
          return (
            <Link
              key={href}
              href={base + href}
              aria-current={active ? "page" : undefined}
              className={`rounded-lg px-3 py-2 whitespace-nowrap ${active ? "bg-brand-soft font-medium" : "text-muted hover:text-ink"}`}
            >
              {label}
            </Link>
          );
        })}
        <button
          type="button"
          className="rounded-lg px-3 py-2 text-left whitespace-nowrap text-muted hover:text-ink md:mt-6"
          onClick={async () => {
            await authClient.signOut();
            router.push("/sign-in");
            router.refresh();
          }}
        >
          Sign out
        </button>
      </nav>
    </header>
  );
}
