"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/components/form";
import { readForm } from "@/lib/forms";
import { myWorkspaces, requireUser } from "@/lib/session";
import { createWorkspace, newBusinessSchema } from "@/services/setup";

export async function createBusiness(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const { data, state } = readForm(newBusinessSchema, form);
  if (!data) return state;
  // One business per account in v1, which also stops a double click making two.
  const [existing] = await myWorkspaces();
  redirect(`/b/${existing?.id ?? (await createWorkspace(user.id, data))}`);
}
