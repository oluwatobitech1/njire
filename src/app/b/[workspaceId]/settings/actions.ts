"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import type { FormState } from "@/components/form";
import type { Tx } from "@/db";
import { deliveryZones } from "@/db/schema";
import { readForm } from "@/lib/forms";
import { inWorkspace } from "@/lib/session";
import * as setup from "@/services/setup";

type Work = (tx: Tx, actor: string) => Promise<unknown>;

/** Every change here is for owners only, checked on the server each time. */
async function asOwner(workspaceId: string, work: Work, message = "Saved"): Promise<FormState> {
  const allowed = await inWorkspace(workspaceId, async (tx, { role, userId }) => {
    if (role !== "owner") return false;
    await work(tx, `user:${userId}`);
    return true;
  });
  revalidatePath(`/b/${workspaceId}`, "layout");
  return allowed ? { message } : { errors: { form: "Only the business owner can change this." } };
}

async function save<S extends z.ZodType>(workspaceId: string, schema: S, form: FormData, work: (data: z.output<S>) => Work, message?: string) {
  const { data, state } = readForm(schema, form);
  return data === undefined ? state : asOwner(workspaceId, work(data as z.output<S>), message);
}

export async function saveProfile(workspaceId: string, _: FormState, form: FormData): Promise<FormState> {
  const { data, values, state } = readForm(setup.profileSchema, form);
  const { hours, errors } = setup.readOpeningHours(values);
  if (!data || Object.keys(errors).length) return { values, errors: { ...state.errors, ...errors } };
  return asOwner(workspaceId, (tx) => setup.saveProfile(tx, workspaceId, data, hours));
}

export async function addZone(workspaceId: string, _: FormState, form: FormData) {
  return save(workspaceId, setup.zoneSchema, form, (data) => (tx) => setup.addZone(tx, workspaceId, data), "Delivery area saved");
}
export async function removeZone(workspaceId: string, id: string) {
  return asOwner(workspaceId, (tx) => tx.delete(deliveryZones).where(eq(deliveryZones.id, id)), "Delivery area removed");
}
export async function addContact(workspaceId: string, _: FormState, form: FormData) {
  return save(workspaceId, setup.contactSchema, form, (data) => (tx, actor) => setup.addContact(tx, workspaceId, actor, data), "Person added");
}
export async function removeContact(workspaceId: string, id: string) {
  return asOwner(workspaceId, (tx, actor) => setup.removeContact(tx, workspaceId, actor, id), "Person removed");
}
export async function saveDiscount(workspaceId: string, _: FormState, form: FormData) {
  return save(workspaceId, setup.discountSchema, form, (data) => (tx, actor) => setup.saveDiscountLimit(tx, workspaceId, actor, data), "Discount limit saved");
}
export async function saveBank(workspaceId: string, _: FormState, form: FormData) {
  return save(workspaceId, setup.bankSchema, form, (data) => (tx, actor) => setup.saveBankAccount(tx, workspaceId, actor, data), "Bank account saved");
}
