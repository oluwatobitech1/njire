import type { ReactNode } from "react";

export function Page({ title, intro, action, children }: { title: string; intro?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">{title}</h1>
          {intro && <p className="mt-2 max-w-prose text-muted">{intro}</p>}
        </div>
        {action}
      </div>
      {children}
    </>
  );
}

export function Section({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <section className="mt-10 max-w-xl border-t border-line pt-8 first:mt-0 first:border-0 first:pt-0">
      <h2 className="font-display text-xl font-semibold">{title}</h2>
      {intro && <p className="mt-1 text-muted">{intro}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** Shown in place of a form to staff, who can look but not change settings. */
export const OwnerOnly = () => <p className="text-muted">Only the business owner can change this.</p>;
