import type { z } from "zod";
import type { FormState } from "@/components/form";

/** Checks a form. On a problem, returns the messages and what was typed, so nothing has to be typed again. */
export function readForm<S extends z.ZodType>(schema: S, form: FormData) {
  const values: Record<string, string> = {};
  for (const [key, value] of form) if (typeof value === "string" && !key.startsWith("$")) values[key] = value;
  const result = schema.safeParse(values);
  if (result.success) return { data: result.data, values, state: {} as FormState };
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) errors[String(issue.path[0] ?? "form")] ??= issue.message;
  return { data: undefined, values, state: { errors, values } as FormState };
}
