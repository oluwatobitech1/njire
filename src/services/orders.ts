import { and, asc, eq, inArray } from "drizzle-orm";
import type { Tx } from "@/db";
import { approvals, conversations, deliveryZones, orderItems, orders, productVariants, products } from "@/db/schema";
import { audit } from "./audit";
import { RuleError } from "./errors";
import { judgeOffer, priceLimits, type OfferVerdict, type PriceLimits } from "./pricing";
import { discountLimitSchema, getMoneyRules } from "./rules";
import { availableStock } from "./stock";

export type Delivery = { name?: string; phone?: string; address?: string; notes?: string };
type Line = { variantId: string; quantity: number };

export type SaveOrder = {
  workspaceId: string;
  conversationId: string;
  /** Leave out to start a new order. */
  orderId?: string;
  lines: Line[];
  deliveryZoneId?: string;
  delivery?: Delivery;
  expectedDeliveryDate?: string;
  /** What the customer asked to pay for the goods, before delivery. */
  requestedGoodsKobo?: number;
};

export type SavedOrder = {
  orderId: string;
  reference: string;
  verdict: OfferVerdict;
  /** The lowest price the agent may offer now. The owner's true minimum is never returned. */
  agentOfferKobo: number;
  goodsKobo: number;
  deliveryKobo: number;
  totalKobo: number;
};

/** Merges repeated variants and checks quantities. */
function cleanLines(lines: Line[]) {
  const merged = new Map<string, number>();
  for (const { variantId, quantity } of lines) {
    if (!Number.isInteger(quantity) || quantity < 1) throw new RuleError("invalid_quantity");
    merged.set(variantId, (merged.get(variantId) ?? 0) + quantity);
  }
  if (merged.size === 0 || [...merged.values()].some((quantity) => quantity > 1000)) throw new RuleError("invalid_quantity");
  return [...merged].map(([variantId, quantity]) => ({ variantId, quantity }));
}

/** Current catalogue prices and limits for a set of lines, always read from the database. */
export async function priceLines(tx: Tx, workspaceId: string, lines: Line[]): Promise<{ limits: PriceLimits; items: PricedItem[] }> {
  const rules = await getMoneyRules(tx, workspaceId);
  const rows = await tx
    .select({ variant: productVariants, product: products })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(and(inArray(productVariants.id, lines.map((l) => l.variantId)), eq(products.active, true), eq(productVariants.active, true)));
  const byId = new Map(rows.map((row) => [row.variant.id, row]));
  const items = lines.map(({ variantId, quantity }) => {
    const row = byId.get(variantId);
    if (!row) throw new RuleError("product_unavailable");
    return {
      variantId,
      quantity,
      productName: row.product.name,
      variantName: row.variant.name,
      unitPriceKobo: row.product.priceKobo,
      floorKobo: row.product.minPriceKobo,
      limit: row.product.discountLimit ? discountLimitSchema.parse(row.product.discountLimit) : rules.discountLimit,
    };
  });
  return { items, limits: priceLimits(items.map((item) => ({ ...item, listKobo: item.unitPriceKobo }))) };
}
type PricedItem = Line & { productName: string; variantName: string; unitPriceKobo: number };

/** Every change to an order starts here, so changes to one order happen one at a time. */
export async function lockOrder(tx: Tx, orderId: string) {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
  if (!order) throw new RuleError("not_found");
  return order;
}

export const orderLines = (tx: Tx, orderId: string) =>
  tx.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.variantId));

/** Creates or updates a draft order. Works out every amount from saved prices and the owner's rules. */
export async function saveOrder(tx: Tx, input: SaveOrder): Promise<SavedOrder> {
  const { workspaceId, conversationId } = input;
  const lines = cleanLines(input.lines);

  const [conversation] = await tx.select().from(conversations).where(eq(conversations.id, conversationId));
  if (!conversation) throw new RuleError("not_found");
  const existing = input.orderId ? await lockOrder(tx, input.orderId) : undefined;
  if (existing && existing.conversationId !== conversationId) throw new RuleError("not_found");
  if (existing && existing.status !== "draft") throw new RuleError("order_not_editable");

  const { items, limits } = await priceLines(tx, workspaceId, lines);
  const available = await availableStock(tx, lines.map((l) => l.variantId), existing?.id);
  for (const { variantId, quantity } of lines) {
    const free = available.get(variantId);
    if (free !== null && (free ?? 0) < quantity) throw new RuleError("out_of_stock");
  }

  let deliveryKobo = 0;
  let zone: { id: string; name: string } | undefined;
  if (input.deliveryZoneId) {
    const [found] = await tx.select().from(deliveryZones).where(eq(deliveryZones.id, input.deliveryZoneId));
    if (!found) throw new RuleError("not_found");
    deliveryKobo = found.feeKobo;
    zone = { id: found.id, name: found.name };
  }

  const { verdict, goodsKobo } = judgeOffer(limits, input.requestedGoodsKobo);
  const values = {
    subtotalKobo: limits.listKobo,
    discountKobo: limits.listKobo - goodsKobo,
    deliveryKobo,
    totalKobo: goodsKobo + deliveryKobo,
    delivery: { ...input.delivery, zone },
    expectedDeliveryDate: input.expectedDeliveryDate ?? null,
    updatedAt: new Date(),
  };
  const [order] = existing
    ? await tx.update(orders).set(values).where(eq(orders.id, existing.id)).returning()
    : await tx
        .insert(orders)
        .values({ workspaceId, conversationId, customerId: conversation.customerId, ...values })
        .returning();

  if (existing) {
    await tx.delete(orderItems).where(eq(orderItems.orderId, order.id));
    // The owner must never approve terms that have since changed.
    await tx.update(approvals).set({ status: "cancelled" }).where(and(eq(approvals.orderId, order.id), eq(approvals.status, "pending")));
  }
  await tx.insert(orderItems).values(
    items.map(({ variantId, quantity, productName, variantName, unitPriceKobo }) => ({
      workspaceId,
      orderId: order.id,
      variantId,
      quantity,
      productName,
      variantName,
      unitPriceKobo,
    })),
  );
  await audit(tx, {
    workspaceId,
    actor: "agent",
    action: existing ? "order.updated" : "order.created",
    target: order.id,
    details: { verdict, goodsKobo, deliveryKobo },
  });
  return {
    orderId: order.id,
    reference: order.reference,
    verdict,
    agentOfferKobo: limits.agentKobo,
    goodsKobo,
    deliveryKobo,
    totalKobo: order.totalKobo,
  };
}

/** The next step staff may record by hand. Payment steps are never in this list. */
export const nextStep = { paid: "in_fulfilment", in_fulfilment: "delivered" } as const;

/** Moves a paid order forward one step. Tapping twice, or from an old page, changes nothing. */
export async function advanceOrder(tx: Tx, input: { workspaceId: string; orderId: string; to: "in_fulfilment" | "delivered"; actor: string }) {
  const order = await lockOrder(tx, input.orderId);
  if (!(order.status in nextStep) || nextStep[order.status as keyof typeof nextStep] !== input.to) return false;
  await tx.update(orders).set({ status: input.to, updatedAt: new Date() }).where(eq(orders.id, order.id));
  await audit(tx, { workspaceId: input.workspaceId, actor: input.actor, action: `order.${input.to}`, target: order.id });
  return true;
}
