import Link from "next/link";
import { Conversation } from "@/components/conversation";
import { buttonClass } from "@/components/styles";

const steps = [
  ["Add what you sell", "Type in your products or upload a spreadsheet, with sizes, stock and delivery fees."],
  ["Set your limits", "Choose the lowest price you accept, and how much discount your agent may give alone."],
  ["Approve each sale", "See who is buying and what they will pay, then approve, change the price or decline."],
];

export default function Home() {
  return (
    <>
      <div className="bg-forest text-white">
        <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
          <p className="font-display text-2xl font-bold">Njire</p>
          <Link href="/sign-in" className="rounded-md px-3 py-2 font-medium hover:bg-forest-raised focus-visible:outline-2 focus-visible:outline-white">
            Sign in
          </Link>
        </header>
        <main className="mx-auto grid max-w-6xl items-center gap-12 px-5 pt-10 pb-20 sm:px-8 lg:grid-cols-[1.2fr_1fr] lg:gap-20 lg:pt-16 lg:pb-28">
          <div>
            <h1 className="max-w-xl font-display text-[2.6rem] leading-[1.06] font-semibold tracking-tight text-balance sm:text-6xl">
              Your customers get answers. You keep the final say.
            </h1>
            <p className="mt-6 max-w-lg text-lg text-forest-text">
              Njire is an AI sales agent for small businesses. It knows your products and prices, and asks you before any money step.
            </p>
            <Link
              href="/sign-up"
              className="mt-8 inline-flex rounded-md bg-white px-5 py-3 font-semibold text-forest hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Set up your business
            </Link>
          </div>
          <Conversation />
        </main>
      </div>
      <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-24">
        <h2 className="max-w-lg font-display text-3xl font-semibold tracking-tight text-balance">You set the rules, then your agent works within them</h2>
        <ol className="mt-10 grid gap-8 md:grid-cols-3 md:gap-10">
          {steps.map(([title, detail], index) => (
            <li key={title} className="border-t-2 border-brand pt-5">
              <h3 className="text-lg font-semibold">
                {index + 1}. {title}
              </h3>
              <p className="mt-2 text-muted">{detail}</p>
            </li>
          ))}
        </ol>
        <Link href="/sign-up" className={`${buttonClass} mt-12`}>
          Create your account
        </Link>
      </section>
    </>
  );
}
