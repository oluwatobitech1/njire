import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, withUser, withWorkspace, type Tx } from "@/db";
import * as t from "@/db/schema";
import { closeQueue } from "@/jobs/queue";
import { decideApproval, releasePayment, requestApproval, type Decider, type Decision } from "@/services/approvals";
import { eraseCustomer } from "@/services/customers";
import { saveOrder } from "@/services/orders";
import { availableStock, sellReservedStock } from "@/services/stock";
import { createBusiness, createShop } from "./helpers";

afterAll(async () => {
  await closeQueue();
  await closePool();
});

type Shop = Awaited<ReturnType<typeof createShop>>;
const run = <T>(shop: Shop, work: (tx: Tx) => Promise<T>) => withWorkspace(shop.workspaceId, work);
const save = (shop: Shop, requested?: number, quantity?: number, orderId?: string) =>
  run(shop, (tx) => saveOrder(tx, { ...shop.order(requested, quantity), orderId }));
const ask = (shop: Shop, orderId: string) =>
  run(shop, (tx) => requestApproval(tx, { workspaceId: shop.workspaceId, orderId }));
const decide = (shop: Shop, approvalId: string, decision: Decision, decider: Decider = { contactId: shop.approver.id }) =>
  run(shop, (tx) => decideApproval(tx, { workspaceId: shop.workspaceId, approvalId, decider, decision }));
const release = (shop: Shop, orderId: string) =>
  run(shop, (tx) => releasePayment(tx, { workspaceId: shop.workspaceId, orderId }));
const orderOf = async (shop: Shop, id: string) => (await run(shop, (tx) => tx.select().from(t.orders).where(eq(t.orders.id, id))))[0];
const free = async (shop: Shop) => (await run(shop, (tx) => availableStock(tx, [shop.variant.id]))).get(shop.variant.id);

async function approvedOrder(shop: Shop, quantity = 1) {
  const { orderId } = await save(shop, undefined, quantity);
  await decide(shop, (await ask(shop, orderId)).id, { type: "approve" });
  return orderId;
}

describe("orders and discounts", () => {
  it("works out every amount from the database", async () => {
    const shop = await createShop();
    expect(await save(shop, 3_800_000)).toMatchObject({
      verdict: "within_limit",
      goodsKobo: 3_800_000,
      deliveryKobo: 200_000,
      totalKobo: 4_000_000,
    });
  });

  it("never returns the owner's lowest price", async () => {
    const shop = await createShop();
    const result = await save(shop, 100);
    expect(result).toMatchObject({ verdict: "refused", goodsKobo: 3_800_000 });
    expect(JSON.stringify(result)).not.toContain("3500000");
  });

  it("refuses items that are hidden, sold out, or belong to another business", async () => {
    const shop = await createShop({ stock: 1 });
    await expect(save(shop, undefined, 2)).rejects.toThrow("out_of_stock");
    await expect(save(shop, undefined, 0)).rejects.toThrow("invalid_quantity");
    const other = await createShop();
    const stolen = { ...shop.order(), lines: [{ variantId: other.variant.id, quantity: 1 }] };
    await expect(run(shop, (tx) => saveOrder(tx, stolen))).rejects.toThrow("product_unavailable");
    await run(shop, (tx) => tx.update(t.products).set({ active: false }));
    await expect(save(shop)).rejects.toThrow("product_unavailable");
  });
});

describe("payment instructions need the owner", () => {
  it("are blocked without approval, even at full price", async () => {
    const shop = await createShop();
    const { orderId } = await save(shop);
    await expect(release(shop, orderId)).rejects.toThrow("approval_required");
    await ask(shop, orderId);
    await expect(release(shop, orderId)).rejects.toThrow("approval_required");
    expect((await orderOf(shop, orderId)).status).toBe("draft");
  });

  it("are released once after approval, for the approved amount", async () => {
    const shop = await createShop();
    const { orderId } = await save(shop, 3_600_000);
    expect(await decide(shop, (await ask(shop, orderId)).id, { type: "approve" })).toBe("approved");
    expect(await release(shop, orderId)).toMatchObject({ totalKobo: 3_800_000 });
    expect((await orderOf(shop, orderId)).status).toBe("awaiting_payment");
    await expect(release(shop, orderId)).rejects.toThrow("order_not_editable");
  });

  it("asks once and messages the approval contact once, however often it is called", async () => {
    const shop = await createShop();
    const { orderId } = await save(shop);
    const all = await Promise.all([ask(shop, orderId), ask(shop, orderId), ask(shop, orderId)]);
    expect(new Set(all.map((a) => a.id)).size).toBe(1);
    const sent = await run(shop, (tx) => tx.select().from(t.outboundMessages));
    expect(sent.map((m) => [m.kind, m.recipient])).toEqual([["approval_request", "+2348000000001"]]);
  });

  it("needs a complete delivery address first", async () => {
    const shop = await createShop();
    const { orderId } = await run(shop, (tx) => saveOrder(tx, { ...shop.order(), delivery: { name: "Chioma" } }));
    await expect(ask(shop, orderId)).rejects.toThrow("delivery_incomplete");
  });

  it("cancels the request when the order changes", async () => {
    const shop = await createShop();
    const { orderId } = await save(shop);
    const first = await ask(shop, orderId);
    await save(shop, undefined, 2, orderId);
    expect(await decide(shop, first.id, { type: "approve" })).toBe("already_decided");
    await expect(release(shop, orderId)).rejects.toThrow("approval_required");
  });

  it("does not let an old approval cover a changed order", async () => {
    const shop = await createShop();
    const orderId = await approvedOrder(shop);
    await save(shop, undefined, 2, orderId);
    await expect(release(shop, orderId)).rejects.toThrow("approval_required");
  });

  it("stops if the owner changed the price after approving", async () => {
    const shop = await createShop();
    const orderId = await approvedOrder(shop);
    await run(shop, (tx) => tx.update(t.products).set({ priceKobo: 4_500_000 }));
    await expect(release(shop, orderId)).rejects.toThrow("prices_changed");
  });
});

describe("the owner's decision", () => {
  it("can be an alternative price, within the product's limits", async () => {
    const shop = await createShop();
    const { orderId } = await save(shop, 3_500_000);
    const { id } = await ask(shop, orderId);
    await expect(decide(shop, id, { type: "counter", goodsKobo: 3_499_999 })).rejects.toThrow("price_out_of_range");
    await expect(decide(shop, id, { type: "counter", goodsKobo: 4_000_001 })).rejects.toThrow("price_out_of_range");
    expect(await decide(shop, id, { type: "counter", goodsKobo: 3_700_000 })).toBe("approved");
    expect(await release(shop, orderId)).toMatchObject({ totalKobo: 3_900_000 });
  });

  it("takes back a refused discount and does not ask again for the same terms", async () => {
    const shop = await createShop();
    const { orderId } = await save(shop, 3_500_000);
    expect(await decide(shop, (await ask(shop, orderId)).id, { type: "decline" })).toBe("declined");
    expect((await orderOf(shop, orderId)).totalKobo).toBe(3_800_000 + 200_000);
    await save(shop, 3_500_000, 1, orderId);
    await expect(ask(shop, orderId)).rejects.toThrow("owner_declined");
  });

  it("counts once when Approve and Decline are tapped together, and records who decided", async () => {
    const shop = await createShop();
    const { orderId } = await save(shop);
    const { id } = await ask(shop, orderId);
    const results = await Promise.all([
      decide(shop, id, { type: "approve" }),
      decide(shop, id, { type: "decline" }),
      decide(shop, id, { type: "approve" }),
    ]);
    expect(results.filter((r) => r === "already_decided")).toHaveLength(2);
    const [saved] = await run(shop, (tx) => tx.select().from(t.approvals));
    expect(saved.decidedByContactId).toBe(shop.approver.id);
    expect(saved.decidedAt).toBeInstanceOf(Date);
  });

  it("is refused from staff, fulfilment contacts and other businesses", async () => {
    const shop = await createShop();
    const { orderId } = await save(shop);
    const { id } = await ask(shop, orderId);
    const staffId = randomUUID();
    await withUser(staffId, (tx) => tx.insert(t.users).values({ id: staffId, email: `${staffId}@example.com` }));
    await run(shop, (tx) => tx.insert(t.memberships).values({ workspaceId: shop.workspaceId, userId: staffId, role: "staff" }));
    const other = await createShop();
    for (const decider of [{ userId: staffId }, { contactId: shop.packer.id }, { contactId: other.approver.id }])
      await expect(decide(shop, id, { type: "approve" }, decider)).rejects.toThrow("not_authorised");
    await expect(decide(other, id, { type: "approve" })).rejects.toThrow("not_found");
  });

  it("is too late once the request has expired", async () => {
    const shop = await createShop({ rules: { approvalExpiryMinutes: 0.005 } });
    const { orderId } = await save(shop);
    const { id } = await ask(shop, orderId);
    await new Promise((done) => setTimeout(done, 400));
    expect(await decide(shop, id, { type: "approve" })).toBe("expired");
  });
});

describe("stock", () => {
  it("sells the last item to only one of several customers", async () => {
    const shop = await createShop({ stock: 1 });
    const orders = [await approvedOrder(shop), await approvedOrder(shop), await approvedOrder(shop)];
    const results = await Promise.allSettled(orders.map((id) => release(shop, id)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results) if (r.status === "rejected") expect(r.reason.message).toBe("out_of_stock");
    expect(await free(shop)).toBe(0);
    // The approval of a customer who lost out was not used up.
    const unused = await run(shop, (tx) => tx.select().from(t.approvals));
    expect(unused.filter((a) => a.usedAt === null)).toHaveLength(2);
  });

  it("is deducted once when sold", async () => {
    const shop = await createShop({ stock: 5 });
    const orderId = await approvedOrder(shop, 2);
    await release(shop, orderId);
    expect(await free(shop)).toBe(3);
    await run(shop, (tx) => sellReservedStock(tx, orderId));
    await expect(run(shop, (tx) => sellReservedStock(tx, orderId))).rejects.toThrow("out_of_stock");
    const [variant] = await run(shop, (tx) => tx.select().from(t.productVariants));
    expect(variant.stock).toBe(3);
  });

  it("is not limited when the owner does not track it", async () => {
    const shop = await createShop({ stock: null });
    const orderId = await approvedOrder(shop, 50);
    await release(shop, orderId);
    await run(shop, (tx) => sellReservedStock(tx, orderId));
    expect(await free(shop)).toBeNull();
  });
});

describe("erasing a customer", () => {
  it("removes personal details and keeps the decision history", async () => {
    const shop = await createShop();
    const { orderId } = await save(shop);
    await decide(shop, (await ask(shop, orderId)).id, { type: "decline" });
    await run(shop, async (tx) => {
      const base = { workspaceId: shop.workspaceId, customerId: shop.customer.id };
      await tx.insert(t.customerEvents).values({ ...base, kind: "birthday", month: 2, day: 29 });
      await tx.insert(t.messages).values({
        workspaceId: shop.workspaceId,
        conversationId: shop.conversation.id,
        direction: "in",
        sender: "customer",
        content: "I am Chioma Obi",
      });
      await eraseCustomer(tx, { ...base, actor: "test" });
    });
    await run(shop, async (tx) => {
      const everything: unknown[][] = [];
      for (const table of [t.approvals, t.customers, t.orders, t.messages, t.customerEvents, t.customerIdentities, t.outboundMessages, t.auditLog])
        everything.push(await tx.select().from(table));
      const text = JSON.stringify(everything);
      expect(text).not.toMatch(/Chioma|2348000000003|Admiralty/);
      expect(everything[0]).toHaveLength(1);
    });
  });

  it("waits until an open order is finished", async () => {
    const shop = await createShop();
    await release(shop, await approvedOrder(shop));
    const erase = run(shop, (tx) =>
      eraseCustomer(tx, { workspaceId: shop.workspaceId, customerId: shop.customer.id, actor: "test" }),
    );
    await expect(erase).rejects.toThrow("order_in_progress");
  });
});

describe("customer dates", () => {
  it("rejects a day that does not exist, and a second birthday", async () => {
    const shop = await createBusiness("Dates");
    const add = (month: number, day: number) =>
      withWorkspace(shop.workspaceId, (tx) =>
        tx.insert(t.customerEvents).values({ workspaceId: shop.workspaceId, customerId: shop.customer.id, kind: "birthday", month, day }),
      );
    await expect(add(2, 30)).rejects.toThrow();
    await expect(add(4, 31)).rejects.toThrow();
    await add(2, 29);
    await expect(add(3, 1)).rejects.toThrow();
  });
});
