import { and, asc, eq, gt, inArray, ne, sql } from "drizzle-orm";
import type { Tx } from "@/db";
import { orderItems, productVariants, stockReservations } from "@/db/schema";
import { RuleError } from "./errors";

/** Units free to sell: stock minus what is held for other orders. Null means stock is not tracked. */
export async function availableStock(tx: Tx, variantIds: string[], forOrderId?: string) {
  const variants = await tx
    .select({ id: productVariants.id, stock: productVariants.stock })
    .from(productVariants)
    .where(inArray(productVariants.id, variantIds));
  const held = await tx
    .select({ id: stockReservations.variantId, quantity: sql<number>`sum(${stockReservations.quantity})::int` })
    .from(stockReservations)
    .where(
      and(
        inArray(stockReservations.variantId, variantIds),
        eq(stockReservations.status, "active"),
        gt(stockReservations.expiresAt, sql`clock_timestamp()`),
        forOrderId ? ne(stockReservations.orderId, forOrderId) : undefined,
      ),
    )
    .groupBy(stockReservations.variantId);
  const heldById = new Map(held.map((row) => [row.id, row.quantity]));
  return new Map(variants.map((v) => [v.id, v.stock === null ? null : Math.max(0, v.stock - (heldById.get(v.id) ?? 0))]));
}

/** Locks variants in a fixed order, so two orders can never wait on each other forever. */
async function lockVariants(tx: Tx, variantIds: string[]) {
  await tx
    .select({ id: productVariants.id })
    .from(productVariants)
    .where(inArray(productVariants.id, variantIds))
    .orderBy(asc(productVariants.id))
    .for("update");
}

const itemsOf = (tx: Tx, orderId: string) => tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));

/** Holds stock for an order. Throws if any item has run out. */
export async function reserveStock(tx: Tx, order: { id: string; workspaceId: string }, expiresAt: Date) {
  const items = await itemsOf(tx, order.id);
  const ids = items.map((item) => item.variantId);
  await lockVariants(tx, ids);
  const available = await availableStock(tx, ids, order.id);
  for (const item of items) {
    const free = available.get(item.variantId);
    if (free === undefined) throw new RuleError("product_unavailable");
    if (free !== null && free < item.quantity) throw new RuleError("out_of_stock");
  }
  await releaseStock(tx, order.id);
  await tx.insert(stockReservations).values(
    items.map((item) => ({
      workspaceId: order.workspaceId,
      orderId: order.id,
      variantId: item.variantId,
      quantity: item.quantity,
      expiresAt,
    })),
  );
}

export async function releaseStock(tx: Tx, orderId: string) {
  await tx
    .update(stockReservations)
    .set({ status: "released" })
    .where(and(eq(stockReservations.orderId, orderId), eq(stockReservations.status, "active")));
}

/** Turns an order's held stock into sold stock. Call this in the same transaction that marks it paid. */
export async function sellReservedStock(tx: Tx, orderId: string) {
  const items = await itemsOf(tx, orderId);
  const ids = items.map((item) => item.variantId);
  await lockVariants(tx, ids);
  const sold = await tx
    .update(stockReservations)
    .set({ status: "sold" })
    .where(
      and(
        eq(stockReservations.orderId, orderId),
        eq(stockReservations.status, "active"),
        gt(stockReservations.expiresAt, sql`clock_timestamp()`),
      ),
    )
    .returning();
  // A payment that arrives after the hold ended needs a person to look at it.
  if (sold.length !== items.length) throw new RuleError("out_of_stock");
  for (const { variantId, quantity } of sold) {
    await tx
      .update(productVariants)
      // Untracked stock stays untracked. If the owner lowered the count meanwhile, stop at zero.
      .set({ stock: sql`CASE WHEN ${productVariants.stock} IS NULL THEN NULL ELSE greatest(0, ${productVariants.stock} - ${quantity}) END` })
      .where(eq(productVariants.id, variantId));
  }
}
