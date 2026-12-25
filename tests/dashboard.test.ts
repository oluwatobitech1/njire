import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, withUser, withWorkspace, type Tx } from "@/db";
import * as t from "@/db/schema";
import { countPending, decideApproval, listApprovals, releasePayment, requestApproval } from "@/services/approvals";
import { closeQueue } from "@/jobs/queue";
import { customersSince, listCustomers, listOrders, orderCounts, salesByDay, topProducts } from "@/services/insights";
import { advanceOrder, saveOrder } from "@/services/orders";
import { addSampleData } from "@/services/sample";
import { createShop } from "./helpers";

afterAll(async () => {
  await closeQueue();
  await closePool();
});

type Shop = Awaited<ReturnType<typeof createShop>>;
const run = <T>(shop: Shop, work: (tx: Tx) => Promise<T>) => withWorkspace(shop.workspaceId, work);

async function sell(shop: Shop, paidAt = new Date()) {
  return run(shop, async (tx) => {
    const { orderId, totalKobo } = await saveOrder(tx, shop.order());
    await tx.insert(t.payments).values({
      workspaceId: shop.workspaceId, orderId, method: "paystack", status: "confirmed",
      amountKobo: totalKobo, receivedKobo: totalKobo, confirmedAt: paidAt,
    });
    await tx.update(t.orders).set({ status: "paid", paidAt }).where(eq(t.orders.id, orderId));
    return orderId;
  });
}

describe("figures on the home page", () => {
  it("count only paid orders, on the business's own calendar day", async () => {
    const shop = await createShop();
    await sell(shop);
    await sell(shop);
    await run(shop, (tx) => saveOrder(tx, shop.order())); // an unpaid draft
    await sell(shop, new Date(Date.now() - 30 * 86_400_000)); // too old
    const days = await run(shop, (tx) => salesByDay(tx, "Africa/Lagos"));
    expect(days).toHaveLength(14);
    expect(days.at(-1)).toMatchObject({ kobo: 8_400_000, count: 2 });
    expect(days.slice(0, -1).every((day) => day.kobo === 0)).toBe(true);
    expect(await run(shop, orderCounts)).toEqual({ paid: 3, draft: 1 });
    expect(await run(shop, topProducts)).toEqual([{ name: "Green gown", units: 3 }]);
  });

  it("puts a sale just after midnight in Lagos on the new day", async () => {
    const shop = await createShop();
    const midnight = new Date();
    midnight.setUTCHours(23, 30, 0, 0); // 00:30 the next day in Lagos
    if (midnight > new Date()) midnight.setUTCDate(midnight.getUTCDate() - 1);
    await sell(shop, midnight);
    const days = await run(shop, (tx) => salesByDay(tx, "Africa/Lagos"));
    const expected = midnight.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" });
    expect(days.find((day) => day.count === 1)?.label).toBe(expected);
  });

  it("never include another business", async () => {
    const [mine, other] = [await createShop(), await createShop()];
    await sell(other);
    await run(mine, async (tx) => {
      expect(await listOrders(tx, { limit: 10 })).toEqual([]);
      expect((await salesByDay(tx, "Africa/Lagos")).every((day) => day.kobo === 0)).toBe(true);
      expect(await listCustomers(tx, { limit: 10 })).toHaveLength(1);
      expect(await listCustomers(tx, { id: other.customer.id, limit: 1 })).toEqual([]);
      expect(await customersSince(tx, new Date(0))).toBe(1);
    });
  });
});

describe("customer search", () => {
  it("adds up spending and treats % as a plain character", async () => {
    const shop = await createShop();
    await sell(shop);
    const [found] = await run(shop, (tx) => listCustomers(tx, { search: "chio", limit: 10 }));
    expect(found).toMatchObject({ orders: 1, spentKobo: 4_200_000 });
    expect(await run(shop, (tx) => listCustomers(tx, { search: "%", limit: 10 }))).toEqual([]);
  });
});

describe("moving an order along", () => {
  it("goes one step at a time and ignores a second tap", async () => {
    const shop = await createShop();
    const orderId = await sell(shop);
    const move = (to: "in_fulfilment" | "delivered") => run(shop, (tx) => advanceOrder(tx, { workspaceId: shop.workspaceId, orderId, to, actor: "test" }));
    expect(await move("delivered")).toBe(false);
    expect(await move("in_fulfilment")).toBe(true);
    expect(await move("in_fulfilment")).toBe(false);
    expect(await move("delivered")).toBe(true);
  });

  it("cannot move an unpaid order", async () => {
    const shop = await createShop();
    const { orderId } = await run(shop, (tx) => saveOrder(tx, shop.order()));
    expect(await run(shop, (tx) => advanceOrder(tx, { workspaceId: shop.workspaceId, orderId, to: "in_fulfilment", actor: "test" }))).toBe(false);
  });
});

describe("the approvals page", () => {
  it("lists a request until the owner answers it from the dashboard", async () => {
    const shop = await createShop();
    const ownerId = randomUUID();
    await withUser(ownerId, (tx) => tx.insert(t.users).values({ id: ownerId, email: `${ownerId}@example.com` }));
    await run(shop, (tx) => tx.insert(t.memberships).values({ workspaceId: shop.workspaceId, userId: ownerId, role: "owner" }));
    const orderId = await run(shop, async (tx) => {
      const { orderId } = await saveOrder(tx, shop.order(3_600_000));
      await requestApproval(tx, { workspaceId: shop.workspaceId, orderId });
      return orderId;
    });
    const [item] = await run(shop, (tx) => listApprovals(tx, { pending: true, limit: 10 }));
    expect(item).toMatchObject({ customer: "Chioma", goodsKobo: 3_600_000, terms: { listKobo: 4_000_000, agentOfferKobo: 3_800_000 } });
    expect(await run(shop, countPending)).toBe(1);
    await run(shop, (tx) =>
      decideApproval(tx, { workspaceId: shop.workspaceId, approvalId: item.id, decider: { userId: ownerId }, decision: { type: "counter", goodsKobo: 3_700_000 } }),
    );
    expect(await run(shop, countPending)).toBe(0);
    const [past] = await run(shop, (tx) => listApprovals(tx, { pending: false, limit: 10 }));
    expect(past).toMatchObject({ status: "approved", goodsKobo: 3_700_000 });
    expect(await run(shop, (tx) => releasePayment(tx, { workspaceId: shop.workspaceId, orderId }))).toMatchObject({ totalKobo: 3_900_000 });
  });
});

describe("sample data", () => {
  it("fills an empty business once, and leaves one with orders alone", async () => {
    const id = randomUUID();
    await withWorkspace(id, (tx) => tx.insert(t.workspaces).values({ id, name: "Demo" }));
    expect(await withWorkspace(id, (tx) => addSampleData(tx, id))).toBe(true);
    expect(await withWorkspace(id, (tx) => addSampleData(tx, id))).toBe(false);
    expect(await withWorkspace(id, countPending)).toBe(2);
    const shop = await createShop();
    await sell(shop);
    expect(await run(shop, (tx) => addSampleData(tx, shop.workspaceId))).toBe(false);
  });
});
