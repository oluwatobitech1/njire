"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Links between closely related pages. */
export function Tabs({ label, tabs }: { label: string; tabs: { label: string; href: string }[] }) {
  const path = usePathname();
  return (
    <nav aria-label={label} className="mb-6 flex gap-5 overflow-x-auto border-b border-line">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={path === tab.href ? "page" : undefined}
          className={`-mb-px border-b-2 px-0.5 py-2.5 whitespace-nowrap ${path === tab.href ? "border-brand font-medium" : "border-transparent text-muted hover:text-ink"}`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
