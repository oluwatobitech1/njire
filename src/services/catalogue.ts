import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import Papa from "papaparse";
import { z } from "zod";
import type { Tx } from "@/db";
import { products, productVariants } from "@/db/schema";
import { parseNaira } from "@/lib/format";
import { naira, optionalText, text } from "./setup";

const stock = z.string().trim().transform((value, ctx) => {
  if (value === "") return null; // Not tracked.
  if (/^\d{1,7}$/.test(value)) return Number(value);
  ctx.addIssue({ code: "custom", message: "Stock must be a whole number, or empty if you do not count it" });
  return z.NEVER;
});

const sizes = z
  .array(z.object({ name: z.string().trim().max(60).transform((name) => name || "Default"), stock }))
  .min(1)
  .max(50, "Use 50 sizes or fewer")
  .refine((list) => new Set(list.map((s) => s.name.toLowerCase())).size === list.length, "Each size needs a different name");

export const productSchema = z
  .object({
    name: text("the product name", 120),
    category: optionalText(60),
    description: optionalText(2000),
    price: naira("the price"),
    lowestPrice: naira("the lowest price you accept"),
    active: z.boolean().default(true),
    sizes,
  })
  .refine((p) => p.price > 0, { path: ["price"], message: "The price must be more than zero" })
  .refine((p) => p.lowestPrice > 0, { path: ["lowestPrice"], message: "The lowest price must be more than zero" })
  .refine((p) => p.lowestPrice <= p.price, { path: ["lowestPrice"], message: "The lowest price cannot be above the price" });
export type ProductInput = z.output<typeof productSchema>;

export class DuplicateNameError extends Error {}

export async function saveProduct(tx: Tx, workspaceId: string, input: ProductInput, id?: string) {
  const values = {
    name: input.name,
    category: input.category || null,
    description: input.description,
    priceKobo: input.price,
    minPriceKobo: input.lowestPrice,
    active: input.active,
    updatedAt: new Date(),
  };
  const [clash] = await tx.select({ id: products.id }).from(products).where(sql`lower(${products.name}) = lower(${input.name})`);
  if (clash && clash.id !== id) throw new DuplicateNameError();

  const [product] = id
    ? await tx.update(products).set(values).where(eq(products.id, id)).returning({ id: products.id })
    : await tx.insert(products).values({ workspaceId, ...values }).returning({ id: products.id });
  if (!product) throw new Error("Product not found");

  for (const size of input.sizes) {
    await tx
      .insert(productVariants)
      .values({ workspaceId, productId: product.id, name: size.name, stock: size.stock })
      .onConflictDoUpdate({ target: [productVariants.productId, productVariants.name], set: { stock: size.stock, active: true } });
  }
  // Past orders still point at removed sizes, so they are hidden and not deleted.
  await tx
    .update(productVariants)
    .set({ active: false })
    .where(and(eq(productVariants.productId, product.id), notInArray(productVariants.name, input.sizes.map((s) => s.name))));
  return product.id;
}

export async function listProducts(tx: Tx, id?: string) {
  const rows = await tx.select().from(products).where(id ? eq(products.id, id) : undefined).orderBy(asc(products.name));
  if (!rows.length) return [];
  const variants = await tx
    .select()
    .from(productVariants)
    .where(and(eq(productVariants.active, true), inArray(productVariants.productId, rows.map((p) => p.id))))
    .orderBy(asc(productVariants.name));
  return rows.map((product) => ({ ...product, sizes: variants.filter((v) => v.productId === product.id) }));
}

// CSV ------------------------------------------------------------------------

export const csvColumns = ["name", "size", "price", "lowest_price", "stock", "category", "description"] as const;
const columnNames: Record<string, string> = { lowestPrice: "lowest_price", sizes: "size or stock", name: "name", price: "price", category: "category", description: "description" };
const required = ["name", "price", "lowest_price"];
export type RowError = { row: number; message: string };

/** Reads a CSV with one row per size. Reports every problem with the row number shown in a spreadsheet. */
export function readProductsCsv(csv: string): { products: ProductInput[]; errors: RowError[] } {
  const parsed = Papa.parse<Record<string, string>>(csv.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: false, // Keeps row numbers true to the file.
    transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, "_"),
  });
  const headers = parsed.meta.fields ?? [];
  const missing = required.filter((column) => !headers.includes(column));
  if (missing.length) return { products: [], errors: [{ row: 1, message: `Missing column: ${missing.join(", ")}` }] };

  const errors: RowError[] = [];
  const groups = new Map<string, { row: number; first: Record<string, string>; sizes: { name: string; stock: string }[] }>();
  parsed.data.forEach((data, index) => {
    const row = index + 2;
    const cell = (column: string) => (data[column] ?? "").trim();
    if (csvColumns.every((column) => !cell(column))) return;
    if (parsed.errors.some((e) => e.row === index && e.type !== "Delimiter"))
      return void errors.push({ row, message: "This row has the wrong number of columns. Put quotes around text that contains commas" });
    if (!cell("name")) return void errors.push({ row, message: "Enter the product name" });

    const size = { name: cell("size"), stock: cell("stock") };
    const group = groups.get(cell("name").toLowerCase());
    if (!group) return void groups.set(cell("name").toLowerCase(), { row, first: { ...data }, sizes: [size] });
    for (const column of ["price", "lowest_price"])
      if (cell(column) && parseNaira(cell(column)) !== parseNaira(group.first[column] ?? ""))
        errors.push({ row, message: `Every size of "${cell("name")}" must have the same ${column.replace("_", " ")}` });
    group.sizes.push(size);
  });

  const products: ProductInput[] = [];
  for (const { row, first, sizes } of groups.values()) {
    const result = productSchema.safeParse({
      name: first.name,
      category: first.category ?? "",
      description: first.description ?? "",
      price: first.price ?? "",
      lowestPrice: first.lowest_price ?? "",
      sizes,
    });
    if (result.success) products.push(result.data);
    else for (const issue of result.error.issues) errors.push({ row, message: `${columnNames[String(issue.path[0])] ?? "row"}: ${issue.message}` });
  }
  if (!products.length && !errors.length) errors.push({ row: 2, message: "The file has no products" });
  if (products.length > 2000) errors.push({ row: 1, message: "Upload 2,000 products or fewer at a time" });
  return { products, errors: errors.sort((a, b) => a.row - b.row) };
}

/** Adds new products and updates ones with the same name. */
export async function importProducts(tx: Tx, workspaceId: string, list: ProductInput[]) {
  const existing = await tx.select().from(products);
  const byName = new Map(existing.map((p) => [p.name.toLowerCase(), p]));
  let updated = 0;
  for (const product of list) {
    const old = byName.get(product.name.toLowerCase());
    if (old) updated++;
    // Empty cells leave existing text alone, and a hidden product stays hidden.
    const merged = old && {
      ...product,
      active: old.active,
      category: product.category || (old.category ?? ""),
      description: product.description || old.description,
    };
    await saveProduct(tx, workspaceId, merged ?? product, old?.id);
  }
  return { added: list.length - updated, updated };
}
