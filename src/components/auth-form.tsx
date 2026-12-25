"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { buttonClass, inputClass, quietButtonClass } from "./styles";

const messages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password do not match.",
  PASSWORD_TOO_SHORT: "Use at least 10 characters for your password.",
  INVALID_EMAIL: "Enter a valid email address.",
};

export function AuthForm({ mode, google }: { mode: "sign-up" | "sign-in"; google: boolean }) {
  const signUp = mode === "sign-up";
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const [name, email, password] = ["name", "email", "password"].map((key) => String(form.get(key) ?? "").trim());
    if (signUp && !name) return setError("Enter your name.");
    if (!email || !password) return setError("Enter your email and password.");
    setBusy(true);
    setError("");
    const callbackURL = "/start";
    const result = signUp
      ? await authClient.signUp.email({ name, email, password, callbackURL })
      : await authClient.signIn.email({ email, password, callbackURL });
    setBusy(false);
    // Without a session, the person must confirm their email first.
    const waiting = signUp && !result.error && !result.data?.token;
    if (result.error?.code === "EMAIL_NOT_VERIFIED" || waiting) return setSentTo(email);
    if (result.error?.status === 429) return setError("Too many tries. Wait a minute, then try again.");
    if (result.error) return setError(messages[result.error.code ?? ""] ?? "Something went wrong. Please try again.");
    router.push("/start");
    router.refresh();
  }

  if (sentTo)
    return (
      <div role="status">
        <h1 className="font-display text-3xl font-semibold">Check your email</h1>
        <p className="mt-3 text-muted">
          Open the link we sent to <strong className="text-ink">{sentTo}</strong> to continue. If it is not there, look in your spam folder.
        </p>
        <button type="button" onClick={() => setSentTo("")} className="mt-6 text-brand underline underline-offset-2">
          Use a different email
        </button>
      </div>
    );

  return (
    <>
      <h1 className="font-display text-3xl font-semibold">{signUp ? "Create your account" : "Sign in"}</h1>
      {google && (
        <button
          type="button"
          className={`${quietButtonClass} mt-6 w-full`}
          onClick={() => authClient.signIn.social({ provider: "google", callbackURL: "/start" })}
        >
          Continue with Google
        </button>
      )}
      <form onSubmit={submit} noValidate className="mt-6 space-y-5">
        {signUp && <Input label="Your name" name="name" autoComplete="name" />}
        <Input label="Email" name="email" type="email" autoComplete="email" />
        <Input
          label="Password"
          name="password"
          type="password"
          autoComplete={signUp ? "new-password" : "current-password"}
          hint={signUp ? "At least 10 characters" : undefined}
        />
        <div aria-live="polite">{error && <p className="text-danger">{error}</p>}</div>
        <button type="submit" disabled={busy} className={`${buttonClass} w-full`}>
          {busy ? "Please wait…" : signUp ? "Create account" : "Sign in"}
        </button>
      </form>
      <p className="mt-6 text-muted">
        {signUp ? "Already have an account? " : "New to Njire? "}
        <Link href={signUp ? "/sign-in" : "/sign-up"} className="text-brand underline underline-offset-2">
          {signUp ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </>
  );
}

function Input({ label, name, hint, ...props }: { label: string; name: string; hint?: string; type?: string; autoComplete: string }) {
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block font-medium">
        {label}
      </label>
      <input id={name} name={name} className={inputClass} {...props} />
      {hint && <p className="mt-1.5 text-sm text-muted">{hint}</p>}
    </div>
  );
}
