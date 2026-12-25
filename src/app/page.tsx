import Link from "next/link";
import { buttonClass, quietButtonClass } from "@/components/styles";

export default function Home() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-6xl items-center gap-12 px-6 py-16 md:grid-cols-[1.1fr_1fr] md:px-10">
      <div>
        <p className="font-display text-2xl font-bold text-brand">Njire</p>
        <h1 className="mt-10 max-w-xl font-display text-4xl leading-[1.08] font-semibold tracking-tight text-balance md:text-6xl">
          Your customers get answers. You keep the final say.
        </h1>
        <p className="mt-6 max-w-md text-lg text-muted">
          An AI sales agent that knows your products and prices, and asks you before any money step.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/sign-up" className={buttonClass}>
            Set up your business
          </Link>
          <Link href="/sign-in" className={quietButtonClass}>
            Sign in
          </Link>
        </div>
      </div>

      <figure>
        <ol className="space-y-3 border-l border-line pl-6 md:pl-10">
          <li className="w-fit max-w-[85%] rounded-2xl rounded-bl-sm border border-line bg-white px-4 py-3">
            How much is the green gown?
          </li>
          <li className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-brand px-4 py-3 text-white">
            It’s ₦38,000. Which size do you wear?
          </li>
          <li className="w-fit max-w-[85%] rounded-2xl rounded-bl-sm border border-line bg-white px-4 py-3">
            Size 12. Send your account details
          </li>
          <li className="rounded-2xl bg-brand-soft px-4 py-3">
            <span className="block text-sm text-muted">Sent to the owner</span>
            Send bank details to Chioma for ₦38,000?
          </li>
        </ol>
        <figcaption className="mt-4 pl-6 text-sm text-muted md:pl-10">Example conversation</figcaption>
      </figure>
    </main>
  );
}
