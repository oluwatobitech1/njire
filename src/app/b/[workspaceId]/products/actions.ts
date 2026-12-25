"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/components/form";
import type { ImportState } from "@/components/import-form";
import { readForm } from "@/lib/forms";
import { inWorkspace } from "@/lib/session";
import { audit } from "@/services/audit";
import { DuplicateNameError, importProducts, productSchema, readProductsCsv, saveProduct as save } from "@/services/catalogue";

const ownerOnly = "Only the business owner can change products.";

/** Turns the form's text into the shape productSchema checks. */
const productForm = z.preprocess((input) => {
  const form = input as Record<string, string>;
  let sizes: unknown = [];
  try {
    sizes = JSON.parse(form.sizes ?? "");
  } catch {
    // An unreadable list fails the check below.
  }
  return { ...form, sizes, active: form.active !== "no" };
}, productSchema);

export async function saveProduct(workspaceId: string, productId: string | null, _: FormState, form: FormData): Promise<FormState> {
  const { data, values, state } = readForm(productForm, form);
  if (!data) return state;
  try {
    const allowed = await inWorkspace(workspaceId, async (tx, { role, userId }) => {
      if (role !== "owner") return false;
      const id = await save(tx, workspaceId, data, productId ?? undefined);
      await audit(tx, {
        workspaceId,
        actor: `user:${userId}`,
        action: productId ? "product.updated" : "product.created",
        target: id,
        details: { priceKobo: data.price, minPriceKobo: data.lowestPrice },
      });
      return true;
    });
    if (!allowed) return { values, errors: { form: ownerOnly } };
  } catch (error) {
    if (error instanceof DuplicateNameError) return { values, errors: { name: "You already have a product with this name" } };
    throw error;
  }
  revalidatePath(`/b/${workspaceId}`, "layout");
  redirect(`/b/${workspaceId}/products`);
}

export async function uploadProducts(workspaceId: string, _: ImportState, form: FormData): Promise<ImportState> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { errors: [{ row: 1, message: "Choose a CSV file" }] };
  if (file.size > 900_000) return { errors: [{ row: 1, message: "The file is too large. Split it into smaller files" }] };
  const { products, errors } = readProductsCsv(await file.text());
  if (errors.length) return { errors };
  // All or nothing: a problem part-way leaves the catalogue as it was.
  const result = await inWorkspace(workspaceId, async (tx, { role, userId }) => {
    if (role !== "owner") return null;
    const counts = await importProducts(tx, workspaceId, products);
    await audit(tx, { workspaceId, actor: `user:${userId}`, action: "product.imported", target: workspaceId, details: counts });
    return counts;
  });
  if (!result) return { errors: [{ row: 1, message: ownerOnly }] };
  revalidatePath(`/b/${workspaceId}`, "layout");
  return { message: `Done. ${result.added} added, ${result.updated} updated.` };
}
