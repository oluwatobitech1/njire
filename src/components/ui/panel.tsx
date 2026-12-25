import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./icons";

/** Page heading with an optional way back and actions on the right. */
export function Page({
  title,
  intro,
  action,
  back,
  badge,
  children,
}: {
  title: string;
  intro?: string;
  action?: ReactNode;
  back?: { href: string; label: string };
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      {back && (
        <Link href={back.href} className="-ml-1.5 mb-3 inline-flex items-center gap-1 text-[0.9375rem] text-muted hover:text-ink">
          <Icon name="back" size={18} />
          {back.label}
        </Link>
      )}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-[1.75rem] leading-tight font-semibold tracking-tight text-balance">{title}</h1>
            {badge}
          </div>
          {intro && <p className="mt-1.5 max-w-prose text-muted">{intro}</p>}
        </div>
        {action && <div className="flex flex-wrap gap-2">{action}</div>}
      </div>
      {children}
    </>
  );
}

export function Panel({
  title,
  intro,
  action,
  flush = false,
  children,
  className = "",
}: {
  title?: string;
  intro?: string;
  action?: ReactNode;
  /** Lets tables and lists run to the panel's edges. */
  flush?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`min-w-0 overflow-hidden rounded-lg border border-line bg-surface ${className}`}>
      {title && (
        <div className={`flex flex-wrap items-start justify-between gap-3 px-5 pt-4 ${flush ? "pb-4" : ""}`}>
          <div className="min-w-0">
            <h2 className="text-[1.0625rem] font-semibold">{title}</h2>
            {intro && <p className="mt-0.5 max-w-prose text-[0.9375rem] text-muted">{intro}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={flush ? "" : "p-5"}>{children}</div>
    </section>
  );
}

export function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="px-5 py-12 text-center">
      <p className="font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-muted">{children}</p>
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** Headline figures in one ruled band, so they are compared as a set. */
export function Stats({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line lg:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col bg-surface px-4 py-4 sm:px-5">
          <dt className="text-[0.9375rem] text-muted">{item.label}</dt>
          <dd className="mt-1 font-display text-2xl font-semibold tracking-tight">{item.value}</dd>
          {item.note && <dd className="mt-0.5 text-sm text-muted">{item.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** Label and value pairs, for details pages. */
export function Details({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="space-y-3">
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-wrap justify-between gap-x-6 gap-y-0.5">
          <dt className="text-muted">{label}</dt>
          <dd className="min-w-0 text-right break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Shown in place of a form to staff, who can look but not change settings. */
export const OwnerOnly = () => <p className="text-muted">Only the business owner can change this.</p>;
