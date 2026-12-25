"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { authClient } from "@/lib/auth-client";
import { iconButtonClass } from "./styles";
import { Dropdown } from "./ui/dropdown";
import { Icon, type IconName } from "./ui/icons";
import { useToast } from "./ui/toast";

type Props = {
  base: string;
  business: string;
  user: { name: string; email: string; role: "owner" | "staff" };
  waiting: { id: string; text: string; when: string }[];
  waitingCount: number;
  children: ReactNode;
};

const links: { label: string; href: string; icon: IconName }[] = [
  { label: "Home", href: "", icon: "home" },
  { label: "Approvals", href: "/approvals", icon: "approvals" },
  { label: "Orders", href: "/orders", icon: "orders" },
  { label: "Customers", href: "/customers", icon: "customers" },
  { label: "Products", href: "/products", icon: "products" },
  { label: "Settings", href: "/settings", icon: "settings" },
];

/** The frame around every signed-in page: sidebar on wide screens, a drawer on phones, and the top bar. */
export function Shell({ base, business, user, waiting, waitingCount, children }: Props) {
  const path = usePathname();
  const router = useRouter();
  const toast = useToast();
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => drawer.current?.close(), [path]);

  async function signOut() {
    const { error } = await authClient.signOut();
    if (error) return toast("Could not sign you out. Check your connection and try again.", true);
    router.push("/sign-in");
    router.refresh();
  }

  const menu = (
    <>
      <div className="px-5 pt-5 pb-6">
        <p className="font-display text-xl font-bold text-white">Njire</p>
        <p className="mt-0.5 truncate text-forest-text">{business}</p>
      </div>
      <nav aria-label="Main" className="space-y-0.5 px-3">
        {links.map(({ label, href, icon }) => {
          const active = href ? path.startsWith(base + href) : path === base;
          return (
            <Link
              key={href}
              href={base + (href === "/settings" ? "/settings/business" : href)}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-md px-3 py-2 focus-visible:outline-2 focus-visible:outline-white ${
                active ? "bg-forest-raised font-medium text-white" : "text-forest-text hover:text-white"
              }`}
            >
              <Icon name={icon} />
              <span className="flex-1">{label}</span>
              {href === "/approvals" && waitingCount > 0 && (
                <span className="min-w-6 rounded-full bg-[#f3c24b] px-1.5 text-center text-sm font-semibold text-forest">
                  {waitingCount}
                  <span className="sr-only"> waiting</span>
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="hidden bg-forest lg:block">
        <div className="sticky top-0">{menu}</div>
      </aside>
      <dialog
        ref={drawer}
        aria-label="Menu"
        onClick={(event) => event.target === drawer.current && drawer.current.close()}
        className="m-0 h-dvh max-h-none w-72 bg-forest p-0 text-base"
      >
        {menu}
        <button type="button" aria-label="Close menu" onClick={() => drawer.current?.close()} className="absolute top-4 right-4 p-1 text-forest-text hover:text-white">
          <Icon name="close" />
        </button>
      </dialog>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-line bg-surface px-3 sm:px-6 lg:px-8">
          <button type="button" aria-label="Open menu" onClick={() => drawer.current?.showModal()} className={`${iconButtonClass} lg:hidden`}>
            <Icon name="menu" />
          </button>
          <p className="flex-1 truncate font-medium lg:invisible">{business}</p>
          <Dropdown
            label={waitingCount ? `Notifications, ${waitingCount} waiting` : "Notifications"}
            buttonClass={`${iconButtonClass} relative`}
            button={
              <>
                <Icon name="bell" />
                {waitingCount > 0 && <span className="absolute top-1.5 right-1.5 size-2.5 rounded-full border-2 border-surface bg-danger" />}
              </>
            }
          >
            <p className="border-b border-line px-4 py-3 font-semibold">Waiting for approval</p>
            {waiting.length === 0 ? (
              <p className="px-4 py-6 text-center text-muted">Nothing needs your attention.</p>
            ) : (
              <ul className="divide-y divide-line">
                {waiting.map((item) => (
                  <li key={item.id}>
                    <Link href={`${base}/approvals`} className="block px-4 py-3 hover:bg-canvas">
                      {item.text}
                      <span className="block text-sm text-muted">{item.when}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Dropdown>
          <Dropdown
            label="Your account"
            buttonClass="ml-1 flex items-center gap-2 rounded-md py-1 pr-1.5 pl-1 hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand"
            button={
              <>
                <span aria-hidden className="grid size-8 place-items-center rounded-full bg-brand-soft font-semibold text-brand-dark">
                  {(user.name || user.email).charAt(0).toUpperCase()}
                </span>
                <span className="hidden max-w-40 truncate sm:block">{user.name}</span>
                <Icon name="chevron" size={16} />
              </>
            }
          >
            <div className="border-b border-line px-4 py-3">
              <p className="truncate font-semibold">{user.name}</p>
              <p className="truncate text-sm text-muted">{user.email}</p>
              <p className="mt-1 text-sm text-muted">{user.role === "owner" ? "Business owner" : "Staff"}</p>
            </div>
            <button type="button" onClick={signOut} className="block w-full px-4 py-3 text-left hover:bg-canvas">
              Sign out
            </button>
          </Dropdown>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
