import "server-only";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import pg from "pg";
import { sendEmail } from "./email";
import { env } from "./env";

function create() {
  const { DATABASE_URL, APP_URL, AUTH_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, PREVIEW_MODE } = env();
  const confirmEmail = PREVIEW_MODE !== "yes";
  return betterAuth({
    // Its tables live in their own schema, apart from business data.
    database: new pg.Pool({ connectionString: DATABASE_URL, max: 5, options: "-c search_path=auth" }),
    baseURL: APP_URL,
    secret: AUTH_SECRET,
    advanced: { database: { generateId: "uuid" } },
    rateLimit: { storage: "database" },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      requireEmailVerification: confirmEmail,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) =>
        sendEmail({ to: user.email, subject: "Reset your Njire password", text: `Choose a new password: ${url}` }),
    },
    emailVerification: {
      sendOnSignUp: confirmEmail,
      sendOnSignIn: confirmEmail,
      autoSignInAfterVerification: true,
      sendVerificationEmail: ({ user, url }) =>
        sendEmail({ to: user.email, subject: "Confirm your email for Njire", text: `Confirm your email: ${url}` }),
    },
    socialProviders:
      GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET
        ? { google: { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET } }
        : {},
    plugins: [nextCookies()],
  });
}

const store = globalThis as unknown as { njireAuth?: ReturnType<typeof create> };
/** Created on first use, so a build does not need real secrets. */
export const auth = () => (store.njireAuth ??= create());
export const googleEnabled = () => Boolean(env().GOOGLE_CLIENT_ID && env().GOOGLE_CLIENT_SECRET);
