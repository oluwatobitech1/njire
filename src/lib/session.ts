import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { NotAMemberError, withMember, withUser, type Tx } from "@/db";
import { users, workspaces } from "@/db/schema";
import { auth } from "./auth";

/** The signed-in person, or null. Checked once per request. */
export const currentUser = cache(async () => {
  // Reading headers first tells Next.js this page is per-visitor, so a build never needs real secrets.
  const requestHeaders = await headers();
  const session = await auth().api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const { id, email, name } = session.user;
  // Business data has its own user record, protected by the same separation rules.
  await withUser(id, (tx) => tx.insert(users).values({ id, email, name }).onConflictDoNothing());
  return { id, email, name };
});

export async function requireUser() {
  return (await currentUser()) ?? redirect("/sign-in");
}

export const myWorkspaces = cache(async () => {
  const user = await requireUser();
  return withUser(user.id, (tx) =>
    tx.select({ id: workspaces.id, name: workspaces.name }).from(workspaces).orderBy(workspaces.createdAt),
  );
});

/** Runs work inside a business the signed-in person belongs to. Anyone else sees "not found". */
export async function inWorkspace<T>(
  workspaceId: string,
  work: (tx: Tx, context: { role: "owner" | "staff"; userId: string }) => Promise<T>,
): Promise<T> {
  const user = await requireUser();
  if (!z.uuid().safeParse(workspaceId).success) notFound();
  try {
    return await withMember({ userId: user.id, workspaceId }, (tx, role) => work(tx, { role, userId: user.id }));
  } catch (error) {
    if (error instanceof NotAMemberError) notFound();
    throw error;
  }
}
