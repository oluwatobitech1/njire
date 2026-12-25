import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePool, withWorkspace, type Tx } from "@/db";
import * as t from "@/db/schema";
import { createBusiness, databaseError } from "./helpers";

let shop: Awaited<ReturnType<typeof createBusiness>>;
beforeAll(async () => {
  shop = await createBusiness("Money Rules");
});
afterAll(closePool);

const inShop = <T>(work: (tx: Tx) => Promise<T>) => withWorkspace(shop.workspaceId, work);

const request = (minutes = 15) =>
  inShop(async (tx) => {
    const [row] = await tx
      .insert(t.approvals)
      .values({
        workspaceId: shop.workspaceId,
        conversationId: shop.conversation.id,
        type: "discount",
        details: { amountKobo: 200_000 },
        expiresAt: new Date(Date.now() + minutes * 60_000),
      })
      .returning();
    return row.id;
  });

const change = (id: string, values: Partial<typeof t.approvals.$inferInsert>) =>
  inShop((tx) => tx.update(t.approvals).set(values).where(eq(t.approvals.id, id)).returning());

const approve = { status: "approved", decidedBy: "owner", decidedAt: new Date(), offerExpiresAt: new Date(Date.now() + 60_000) } as const;

describe("owner approvals, enforced by the database", () => {
  it("cannot be created already approved", async () => {
    const attempt = inShop((tx) =>
      tx.insert(t.approvals).values({
        workspaceId: shop.workspaceId,
        conversationId: shop.conversation.id,
        type: "discount",
        details: {},
        expiresAt: new Date(Date.now() + 60_000),
        ...approve,
      }),
    );
    expect(await databaseError(attempt)).toMatch(/must start as pending/);
  });

  it("cannot be used before approval, or after a decline", async () => {
    const id = await request();
    expect(await databaseError(change(id, { usedAt: new Date() }))).toMatch(/not usable/);
    await change(id, { ...approve, status: "declined" });
    expect(await databaseError(change(id, { usedAt: new Date() }))).toMatch(/not usable/);
    expect(await databaseError(change(id, approve))).toMatch(/already been decided/);
  });

  it("cannot be approved after it expires", async () => {
    expect(await databaseError(change(await request(-1), approve))).toMatch(/expired/);
  });

  it("stays usable after the request expires, if the owner approved in time", async () => {
    const id = await request(0.005); // 0.3 seconds to answer
    await change(id, approve);
    await new Promise((done) => setTimeout(done, 400));
    expect(await change(id, { usedAt: new Date() })).toHaveLength(1);
  });

  it("cannot be used after the approved offer ends", async () => {
    const id = await request();
    await change(id, { ...approve, offerExpiresAt: new Date(Date.now() - 1000) });
    expect(await databaseError(change(id, { usedAt: new Date() }))).toMatch(/not usable/);
  });

  it("cannot have its terms changed", async () => {
    const id = await request();
    expect(await databaseError(change(id, { details: { amountKobo: 900_000 } }))).toMatch(/terms cannot change/);
  });

  it("can be used exactly once, even when two requests race", async () => {
    const id = await request();
    await change(id, approve);
    const use = () =>
      inShop((tx) =>
        tx
          .update(t.approvals)
          .set({ usedAt: new Date() })
          .where(and(eq(t.approvals.id, id), isNull(t.approvals.usedAt)))
          .returning(),
      );
    const results = await Promise.all([use(), use(), use()]);
    expect(results.filter((rows) => rows.length === 1)).toHaveLength(1);
  });
});

describe("money records", () => {
  it("rejects a lowest price above the selling price", async () => {
    const attempt = inShop((tx) =>
      tx.insert(t.products).values({ workspaceId: shop.workspaceId, name: "Bad", priceKobo: 100, minPriceKobo: 200 }),
    );
    expect(await databaseError(attempt)).toMatch(/products_floor_below_price/);
  });

  it("rejects an order whose total does not add up", async () => {
    const attempt = inShop((tx) =>
      tx.insert(t.orders).values({
        workspaceId: shop.workspaceId,
        customerId: shop.customer.id,
        subtotalKobo: 4_000_000,
        deliveryKobo: 200_000,
        totalKobo: 4_000_000,
      }),
    );
    expect(await databaseError(attempt)).toMatch(/orders_total_adds_up/);
  });

  it("needs a named person to confirm a bank transfer", async () => {
    const attempt = inShop(async (tx) => {
      const base = { workspaceId: shop.workspaceId, customerId: shop.customer.id };
      const [order] = await tx.insert(t.orders).values({ ...base, subtotalKobo: 100, totalKobo: 100 }).returning();
      await tx.insert(t.payments).values({
        workspaceId: shop.workspaceId,
        orderId: order.id,
        method: "bank_transfer",
        status: "confirmed",
        amountKobo: 100,
        receivedKobo: 100,
        confirmedAt: new Date(),
      });
    });
    expect(await databaseError(attempt)).toMatch(/payments_transfer_needs_person/);
  });

  it("cannot mark an order paid without a confirmed payment for the full amount", async () => {
    const attempt = (receivedKobo?: number) =>
      inShop(async (tx) => {
        const [order] = await tx
          .insert(t.orders)
          .values({ workspaceId: shop.workspaceId, customerId: shop.customer.id, subtotalKobo: 500, totalKobo: 500 })
          .returning();
        if (receivedKobo)
          await tx.insert(t.payments).values({
            workspaceId: shop.workspaceId,
            orderId: order.id,
            method: "paystack",
            status: "confirmed",
            amountKobo: receivedKobo,
            receivedKobo,
            confirmedAt: new Date(),
          });
        return tx.update(t.orders).set({ status: "paid" }).where(eq(t.orders.id, order.id)).returning();
      });
    expect(await databaseError(attempt())).toMatch(/no confirmed payment/);
    expect(await databaseError(attempt(400))).toMatch(/no confirmed payment/);
    expect((await attempt(500))[0].status).toBe("paid");
  });

  it("does not let the app rewrite history", async () => {
    await inShop((tx) => tx.insert(t.auditLog).values({ workspaceId: shop.workspaceId, actor: "agent", action: "test" }));
    expect(await databaseError(inShop((tx) => tx.update(t.auditLog).set({ action: "x" })))).toMatch(/permission denied/);
    expect(await databaseError(inShop((tx) => tx.delete(t.auditLog)))).toMatch(/permission denied/);
  });
});
