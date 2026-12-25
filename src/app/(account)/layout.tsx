import Link from "next/link";

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto min-h-dvh max-w-md px-6 py-12">
      <Link href="/" className="font-display text-2xl font-bold text-brand">
        Njire
      </Link>
      <div className="mt-12">{children}</div>
    </main>
  );
}
