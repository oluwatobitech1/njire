import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { closePool, withWorkspace, type Tx } from "@/db";
import * as t from "@/db/schema";
import { handlers } from "@/jobs/handlers";
import { closeQueue, enqueue, openQueue } from "@/jobs/queue";
import { decideApproval, releasePayment, requestApproval } from "@/services/approvals";
import { saveOrder } from "@/services/orders";
import { startWorker } from "@/worker";
import { createShop } from "./helpers";

type Shop = Awaited<ReturnType<typeof createShop>>;
const run = <T>(shop: Shop, work: (tx: Tx) => Promise<T>) => withWorkspace(shop.workspaceId, work);

beforeAll(startWorker);
afterAll(async () => {
  await closeQueue();
  await closePool();
});

const open = (shop: Shop) =>
  run(shop, async (tx) => {
    const { orderId } = await saveOrder(tx, shop.order());
    return requestApproval(tx, { workspaceId: shop.workspaceId, orderId });
  });
const status = async (shop: Shop) => (await run(shop, (tx) => tx.select().from(t.approvals)))[0].status;
const kinds = async (shop: Shop) => (await run(shop, (tx) => tx.select().from(t.outboundMessages))).map((m) => m.kind).sort();

it("reminds the owner, tells the customer, then expires the request, with no browser open", async () => {
  const shop = await createShop({
    rules: { approvalReminderMinutes: 0.01, customerNoticeMinutes: 0.02, approvalExpiryMinutes: 0.1 },
  });
  await open(shop);
  await vi.waitFor(async () => expect(await status(shop)).toBe("expired"), { timeout: 15_000, interval: 200 });
  expect(await kinds(shop)).toEqual(["approval_reminder", "approval_request", "customer_notice"]);
}, 20_000);

it("sends nothing more once the owner has answered, and nothing twice", async () => {
  const shop = await createShop();
  const approval = await open(shop);
  const job = { workspaceId: shop.workspaceId, approvalId: approval.id };
  await handlers["approval.remind"](job);
  await handlers["approval.remind"](job);
  expect(await kinds(shop)).toEqual(["approval_reminder", "approval_request"]);
  await run(shop, (tx) =>
    decideApproval(tx, { ...job, decider: { contactId: shop.approver.id }, decision: { type: "approve" } }),
  );
  await handlers["approval.tell_customer"](job);
  await handlers["approval.expire"](job);
  expect(await kinds(shop)).toHaveLength(2);
  expect(await status(shop)).toBe("approved");
});

it("frees the stock and needs a new approval when an offer ends unpaid", async () => {
  const shop = await createShop({ stock: 1, rules: { offerValidMinutes: 0.03 } });
  const approval = await open(shop);
  await run(shop, async (tx) => {
    const ids = { workspaceId: shop.workspaceId, orderId: approval.orderId! };
    await decideApproval(tx, {
      workspaceId: shop.workspaceId,
      approvalId: approval.id,
      decider: { contactId: shop.approver.id },
      decision: { type: "approve" },
    });
    await releasePayment(tx, ids);
  });
  const order = async () => (await run(shop, (tx) => tx.select().from(t.orders).where(eq(t.orders.id, approval.orderId!))))[0];
  expect((await order()).status).toBe("awaiting_payment");
  await vi.waitFor(async () => expect((await order()).status).toBe("draft"), { timeout: 15_000, interval: 200 });
  const retry = run(shop, (tx) => releasePayment(tx, { workspaceId: shop.workspaceId, orderId: approval.orderId! }));
  await expect(retry).rejects.toThrow("approval_required");
}, 20_000);

it("drops the job when the work that created it is undone", async () => {
  const shop = await createShop();
  const orderId = "00000000-0000-4000-8000-000000000000";
  const later = new Date(Date.now() + 3_600_000);
  const attempt = run(shop, async (tx) => {
    await enqueue(tx, "reservation.expire", { workspaceId: shop.workspaceId, orderId }, { startAfter: later });
    throw new Error("undo");
  });
  await expect(attempt).rejects.toThrow("undo");
  const boss = await openQueue();
  const saved = await boss.findJobs<{ workspaceId: string }>("reservation.expire", { data: { workspaceId: shop.workspaceId } });
  expect(saved).toEqual([]);
  // Control: the same job is found when the work succeeds.
  await run(shop, (tx) => enqueue(tx, "reservation.expire", { workspaceId: shop.workspaceId, orderId }, { startAfter: later }));
  expect(await boss.findJobs("reservation.expire", { data: { workspaceId: shop.workspaceId } })).toHaveLength(1);
});
