import { z } from "zod";

const optional = z.string().min(1).optional().or(z.literal("").transform(() => undefined));

const schema = z.object({
  DATABASE_URL: z.string().startsWith("postgres"),
  /** Comma-separated "id:base64key" pairs. The first key encrypts; all can decrypt. */
  ENCRYPTION_KEYS: z.string().min(1),
  /** The address people open, such as https://app.njire.com */
  APP_URL: z.url(),
  /** Signs sign-in cookies. */
  AUTH_SECRET: z.string().min(32),
  /** "yes" lets people sign up without confirming an email. Only for test sites with made-up data. */
  PREVIEW_MODE: z.enum(["yes", "no", ""]).default("no"),
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
});

let cached: z.infer<typeof schema> | undefined;

/** Checked on first use, so a build does not need real secrets. */
export function env() {
  if (cached) return cached;
  const result = schema.safeParse({
    ...process.env,
    // Netlify provides the site address as URL.
    APP_URL: process.env.APP_URL || process.env.URL,
  });
  if (!result.success) {
    // Names only: never print values, which may be secrets.
    const names = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Missing or invalid environment variables: ${names}`);
  }
  return (cached = result.data);
}
