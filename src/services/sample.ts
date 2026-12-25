import { count, eq } from "drizzle-orm";
import type { Tx } from "@/db";
import * as t from "@/db/schema";
import { importProducts, listProducts, readProductsCsv } from "./catalogue";

/*
 * Made-up records for test sites, so the screens can be seen with something in them.
 * The caller must check PREVIEW_MODE: these payments never happened, so this must not run on a live site.
 */

const catalogue = `name,size,price,lowest_price,stock,category,description
Green gown,S,"40,000","35,000",3,Dresses,"Floor length, lined"
Green gown,M,"40,000","35,000",5,Dresses,
Green gown,L,"40,000","35,000",0,Dresses,
Adire two-piece,M,"32,500","28,000",8,Sets,Hand-dyed cotton
Adire two-piece,L,"32,500","28,000",4,Sets,
Beaded bag,,"15,000","13,500",12,Bags,
Leather sandals,40,"22,000","19,500",6,Shoes,
Leather sandals,41,"22,000","19,500",2,Shoes,
Ankara headwrap,,"6,500","5,500",30,Accessories,
Linen shirt,M,"18,000","16,000",9,Shirts,
Linen shirt,L,"18,000","16,000",7,Shirts,`;

const people = ["Chioma Obi", "Tolu Adebayo", "Fatima Bello", "Emeka Nwosu", "Zainab Musa", "Kemi Lawal", "Ibrahim Sani", "Ngozi Eze"];

// days ago, customer, product, quantity, status
const sales: [number, number, string, number, "paid" | "in_fulfilment" | "delivered" | "awaiting_payment"][] = [
  [13, 0, "Beaded bag", 1, "delivered"],
  [12, 1, "Green gown", 1, "delivered"],
  [11, 2, "Linen shirt", 2, "delivered"],
  [9, 3, "Leather sandals", 1, "delivered"],
  [9, 4, "Ankara headwrap", 3, "delivered"],
  [8, 5, "Adire two-piece", 1, "delivered"],
  [6, 0, "Green gown", 1, "delivered"],
  [5, 6, "Leather sandals", 2, "delivered"],
  [4, 7, "Adire two-piece", 2, "delivered"],
  [3, 1, "Beaded bag", 1, "delivered"],
  [2, 2, "Green gown", 1, "in_fulfilment"],
  [2, 5, "Ankara headwrap", 2, "delivered"],
  [1, 3, "Linen shirt", 1, "in_fulfilment"],
  [1, 4, "Adire two-piece", 1, "paid"],
  [0, 7, "Beaded bag", 2, "paid"],
  [0, 6, "Linen shirt", 1, "awaiting_payment"],
];

export async function addSampleData(tx: Tx, workspaceId: string) {
  const [existing] = await tx.select({ n: count() }).from(t.orders);
  if (existing.n > 0) return false;

  await importProducts(tx, workspaceId, readProductsCsv(catalogue).products);
  const products = new Map((await listProducts(tx)).map((p) => [p.name, p]));
  const [zone] = await tx
    .insert(t.deliveryZones)
    .values([
      { workspaceId, name: "Lekki", feeKobo: 200_000, deliveryTime: "Same day" },
      { workspaceId, name: "Ikeja", feeKobo: 250_000, deliveryTime: "1 day" },
      { workspaceId, name: "Outside Lagos", feeKobo: 500_000, deliveryTime: "2 to 4 days" },
    ])
    .onConflictDoUpdate({ target: [t.deliveryZones.workspaceId, t.deliveryZones.name], set: { deliveryTime: "Same day" } })
    .returning();
  const [channel] = await tx
    .insert(t.channels)
    .values({ workspaceId, type: "web", externalId: `sample-${workspaceId}` })
    .returning();

  const now = Date.now();
  const ago = (days: number, hours = 3) => new Date(now - days * 86_400_000 - (days ? hours : 0.5) * 3_600_000);
  const customers = await tx
    .insert(t.customers)
    .values(
      people.map((name, i) => {
        const theirs = sales.filter((sale) => sale[1] === i).map((sale) => sale[0]);
        return {
          workspaceId,
          name,
          phone: `+23480000000${10 + i}`,
          location: i % 2 ? "Ikeja" : "Lekki",
          firstSeenAt: ago(Math.max(...theirs), 5),
          lastSeenAt: ago(Math.min(...theirs)),
        };
      }),
    )
    .returning();
  const conversations = await tx
    .insert(t.conversations)
    .values(customers.map((customer) => ({ workspaceId, customerId: customer.id, channelId: channel.id })))
    .returning();
  await tx.insert(t.customerFacts).values([
    { workspaceId, customerId: customers[0].id, type: "size", value: "Wears size M" },
    { workspaceId, customerId: customers[0].id, type: "preference", value: "Likes green and gold" },
    { workspaceId, customerId: customers[1].id, type: "size", value: "Wears size L" },
    { workspaceId, customerId: customers[4].id, type: "preference", value: "Prefers evening delivery" },
  ]);
  await tx.insert(t.customerEvents).values({ workspaceId, customerId: customers[0].id, kind: "birthday", month: 3, day: 14, confirmedAt: ago(5) });

  const addOrder = async (days: number, person: number, name: string, quantity: number, goodsKobo?: number) => {
    const product = products.get(name)!;
    const size = product.sizes.find((s) => s.stock !== 0)!;
    const subtotalKobo = product.priceKobo * quantity;
    const discountKobo = goodsKobo ? subtotalKobo - goodsKobo : 0;
    const [order] = await tx
      .insert(t.orders)
      .values({
        workspaceId,
        customerId: customers[person].id,
        conversationId: conversations[person].id,
        subtotalKobo,
        discountKobo,
        deliveryKobo: zone.feeKobo,
        totalKobo: subtotalKobo - discountKobo + zone.feeKobo,
        createdAt: ago(days),
        delivery: { name: people[person], phone: customers[person].phone, address: `${12 + person} Sample Street`, zone: { id: zone.id, name: zone.name } },
      })
      .returning();
    await tx.insert(t.orderItems).values({
      workspaceId,
      orderId: order.id,
      variantId: size.id,
      productName: name,
      variantName: size.name,
      quantity,
      unitPriceKobo: product.priceKobo,
    });
    return { order, product, size };
  };

  for (const [days, person, name, quantity, status] of sales) {
    const { order } = await addOrder(days, person, name, quantity);
    if (status === "awaiting_payment") {
      await tx.update(t.orders).set({ status }).where(eq(t.orders.id, order.id));
      continue;
    }
    const paidAt = ago(days, 2);
    await tx.insert(t.payments).values({
      workspaceId,
      orderId: order.id,
      method: "paystack",
      status: "confirmed",
      amountKobo: order.totalKobo,
      receivedKobo: order.totalKobo,
      providerReference: `sample-${order.id}`,
      confirmedAt: paidAt,
    });
    await tx.update(t.orders).set({ status, paidAt, paymentMethod: "paystack" }).where(eq(t.orders.id, order.id));
  }

  // Two requests waiting for the owner: one asks for more than the agent may give.
  for (const [person, name, goodsKobo] of [[0, "Green gown", 3_600_000], [2, "Beaded bag", undefined]] as const) {
    const { order, product, size } = await addOrder(0, person, name, 1, goodsKobo);
    await tx.insert(t.approvals).values({
      workspaceId,
      conversationId: conversations[person].id,
      orderId: order.id,
      type: "payment_instructions",
      createdAt: ago(0),
      expiresAt: new Date(now + 86_400_000),
      details: {
        lines: [{ variantId: size.id, quantity: 1, unitPriceKobo: product.priceKobo }],
        listKobo: product.priceKobo,
        agentOfferKobo: product.priceKobo,
        goodsKobo: goodsKobo ?? product.priceKobo,
        deliveryKobo: order.deliveryKobo,
      },
    });
  }
  return true;
}
