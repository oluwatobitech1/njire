import { randomUUID } from "node:crypto";
import { withWorkspace } from "@/db";
import * as t from "@/db/schema";

/** A business with a product, customer, conversation and channel. */
export async function createBusiness(name: string) {
  const workspaceId = randomUUID();
  return withWorkspace(workspaceId, async (tx) => {
    await tx.insert(t.workspaces).values({ id: workspaceId, name });
    const externalId = `${name}-${workspaceId}`;
    const [product] = await tx
      .insert(t.products)
      .values({ workspaceId, name: "Green gown", priceKobo: 4_000_000, minPriceKobo: 3_600_000 })
      .returning();
    const [customer] = await tx.insert(t.customers).values({ workspaceId, name: "Chioma" }).returning();
    const [channel] = await tx.insert(t.channels).values({ workspaceId, type: "whatsapp", externalId }).returning();
    const [conversation] = await tx
      .insert(t.conversations)
      .values({ workspaceId, customerId: customer.id, channelId: channel.id })
      .returning();
    return { workspaceId, externalId, product, customer, channel, conversation };
  });
}

/** Drizzle wraps database errors, so tests check the original message. */
export async function databaseError(work: Promise<unknown>) {
  try {
    await work;
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    return cause instanceof Error ? cause.message : String(cause);
  }
  return "no error";
}

/** A shop ready to sell: a ₦40,000 gown in one size, delivery, a 5% discount limit and an approval contact. */
export async function createShop(options: { stock?: number | null; rules?: Record<string, unknown> } = {}) {
  const shop = await createBusiness("Shop");
  const { workspaceId } = shop;
  return withWorkspace(workspaceId, async (tx) => {
    await tx.update(t.workspaces).set({
      moneyRules: { discountLimit: { type: "percent", basisPoints: 500 }, ...options.rules },
    });
    await tx.update(t.products).set({ minPriceKobo: 3_500_000 });
    const [variant] = await tx
      .insert(t.productVariants)
      .values({ workspaceId, productId: shop.product.id, name: "M", stock: options.stock === undefined ? 5 : options.stock })
      .returning();
    const [zone] = await tx.insert(t.deliveryZones).values({ workspaceId, name: "Lekki", feeKobo: 200_000 }).returning();
    const [approver] = await tx
      .insert(t.contacts)
      .values({ workspaceId, purpose: "approval", name: "Adaeze", phone: "+2348000000001" })
      .returning();
    const [packer] = await tx
      .insert(t.contacts)
      .values({ workspaceId, purpose: "fulfilment", name: "Tunde", phone: "+2348000000002" })
      .returning();
    await tx
      .insert(t.customerIdentities)
      .values({ workspaceId, customerId: shop.customer.id, channelType: "whatsapp", externalId: "+2348000000003" });
    const order = (requestedGoodsKobo?: number, quantity = 1) => ({
      workspaceId,
      conversationId: shop.conversation.id,
      lines: [{ variantId: variant.id, quantity }],
      deliveryZoneId: zone.id,
      delivery: { name: "Chioma Obi", phone: "+2348000000003", address: "1 Admiralty Way" },
      requestedGoodsKobo,
    });
    return { ...shop, variant, zone, approver, packer, order };
  });
}
