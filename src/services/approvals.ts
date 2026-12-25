import { and, asc, desc, eq, gt, inArray, isNull, not, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/db";
import { approvals, contacts, customers, memberships, orderItems, orders } from "@/db/schema";
import { enqueue } from "@/jobs/queue";
import { audit } from "./audit";
import { RuleError } from "./errors";
import { lockOrder, orderLines, priceLines, type Delivery } from "./orders";
import { queueMessage } from "./outbound";
import { getMoneyRules } from "./rules";
import { releaseStock, reserveStock } from "./stock";

type Order = typeof orders.$inferSelect;
type Approval = typeof approvals.$inferSelect;

/** The exact terms the owner is asked about. No personal details: approvals are kept permanently. */
const termsSchema = z.object({
  lines: z.array(z.object({ variantId: z.string(), quantity: z.number(), unitPriceKobo: z.number() })),
  listKobo: z.number(),
  agentOfferKobo: z.number(),
  goodsKobo: z.number(),
  deliveryKobo: z.number(),
});
type Terms = z.infer<typeof termsSchema>;

const goodsOf = (order: Order) => order.subtotalKobo - order.discountKobo;
const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000);

/** Reads the order against today's catalogue. Throws if a price changed or fell below the minimum. */
async function currentTerms(tx: Tx, order: Order): Promise<Terms> {
  const items = await orderLines(tx, order.id);
  const lines = items.map(({ variantId, quantity, unitPriceKobo }) => ({ variantId, quantity, unitPriceKobo }));
  const { items: priced, limits } = await priceLines(tx, order.workspaceId, lines);
  const samePrices = priced.every((item, i) => item.unitPriceKobo === lines[i].unitPriceKobo);
  if (!samePrices || goodsOf(order) < limits.floorKobo) throw new RuleError("prices_changed");
  return {
    lines,
    listKobo: limits.listKobo,
    agentOfferKobo: limits.agentKobo,
    goodsKobo: goodsOf(order),
    deliveryKobo: order.deliveryKobo,
  };
}

/** True if an approval covers the order exactly as it stands, including an alternative price. */
function covers(approval: Approval, terms: Terms) {
  const approved = termsSchema.parse(approval.details);
  return (
    (approval.counterGoodsKobo ?? approved.goodsKobo) === terms.goodsKobo &&
    approved.deliveryKobo === terms.deliveryKobo &&
    JSON.stringify(approved.lines) === JSON.stringify(terms.lines)
  );
}

async function usableApproval(tx: Tx, orderId: string, terms: Terms) {
  const rows = await tx
    .select()
    .from(approvals)
    .where(
      and(
        eq(approvals.orderId, orderId),
        eq(approvals.status, "approved"),
        isNull(approvals.usedAt),
        gt(approvals.offerExpiresAt, sql`clock_timestamp()`),
      ),
    )
    .orderBy(desc(approvals.createdAt));
  return rows.find((approval) => covers(approval, terms));
}

/** Asks the owner to approve the price and the payment instructions together. Safe to call twice. */
export async function requestApproval(tx: Tx, input: { workspaceId: string; orderId: string }): Promise<Approval> {
  const { workspaceId, orderId } = input;
  const order = await lockOrder(tx, orderId);
  if (order.status !== "draft" || !order.conversationId) throw new RuleError("order_not_editable");
  const delivery = order.delivery as Delivery & { zone?: { id: string } };
  if (!delivery.name || !delivery.phone || !delivery.address || !delivery.zone) throw new RuleError("delivery_incomplete");
  const terms = await currentTerms(tx, order);

  const [pending] = await tx
    .select()
    .from(approvals)
    .where(and(eq(approvals.orderId, orderId), eq(approvals.status, "pending"), gt(approvals.expiresAt, sql`clock_timestamp()`)));
  if (pending && covers(pending, terms)) return pending;
  const approved = await usableApproval(tx, orderId, terms);
  if (approved) return approved;
  // Do not pester the owner with an offer they already refused.
  const refused = await tx.select().from(approvals).where(and(eq(approvals.orderId, orderId), eq(approvals.status, "declined")));
  if (refused.some((approval) => covers(approval, terms))) throw new RuleError("owner_declined");

  await tx
    .update(approvals)
    .set({ status: "expired" })
    .where(and(eq(approvals.orderId, orderId), eq(approvals.status, "pending")));
  const rules = await getMoneyRules(tx, workspaceId);
  const [approval] = await tx
    .insert(approvals)
    .values({
      workspaceId,
      conversationId: order.conversationId,
      orderId,
      type: "payment_instructions",
      details: terms,
      expiresAt: minutesFromNow(rules.approvalExpiryMinutes),
    })
    .returning();

  await messageApprovers(tx, approval, "approval_request");
  const job = { workspaceId, approvalId: approval.id };
  await enqueue(tx, "approval.remind", job, { startAfter: minutesFromNow(rules.approvalReminderMinutes) });
  await enqueue(tx, "approval.tell_customer", job, { startAfter: minutesFromNow(rules.customerNoticeMinutes) });
  await enqueue(tx, "approval.expire", job, { startAfter: approval.expiresAt });
  await audit(tx, { workspaceId, actor: "agent", action: "approval.requested", target: approval.id, details: { orderId } });
  return approval;
}

/** Queues a message to every approval contact with a WhatsApp number. The dashboard shows it regardless. */
export async function messageApprovers(tx: Tx, approval: Approval, kind: "approval_request" | "approval_reminder") {
  const people = await tx.select().from(contacts).where(eq(contacts.purpose, "approval"));
  for (const person of people) {
    if (!person.phone) continue;
    await queueMessage(tx, {
      workspaceId: approval.workspaceId,
      kind,
      channel: "whatsapp",
      recipient: person.phone,
      payload: { approvalId: approval.id },
      dedupeKey: `${kind}:${approval.id}:${person.id}`,
      orderId: approval.orderId,
      approvalId: approval.id,
    });
  }
}

export type Decision = { type: "approve" } | { type: "decline" } | { type: "counter"; goodsKobo: number };
export type Decider = { contactId: string } | { userId: string };
export type DecisionResult = "approved" | "declined" | "already_decided" | "expired";

/** Only a saved approval contact, or an owner signed in to the dashboard, may decide. */
async function checkDecider(tx: Tx, workspaceId: string, decider: Decider) {
  if ("contactId" in decider) {
    const [contact] = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.id, decider.contactId), eq(contacts.purpose, "approval")));
    if (!contact) throw new RuleError("not_authorised");
    return { label: `contact:${contact.id}`, decidedByContactId: contact.id };
  }
  const [member] = await tx
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, decider.userId)));
  if (member?.role !== "owner") throw new RuleError("not_authorised");
  return { label: `user:${decider.userId}`, decidedByUserId: decider.userId };
}

/** Records the owner's answer. A second answer, or one after expiry, changes nothing. */
export async function decideApproval(
  tx: Tx,
  input: { workspaceId: string; approvalId: string; decider: Decider; decision: Decision },
): Promise<DecisionResult> {
  const { workspaceId, approvalId, decider, decision } = input;
  const { label, ...decidedBy } = await checkDecider(tx, workspaceId, decider);

  const [found] = await tx.select({ orderId: approvals.orderId }).from(approvals).where(eq(approvals.id, approvalId));
  if (!found?.orderId) throw new RuleError("not_found");
  const order = await lockOrder(tx, found.orderId);
  const [approval] = await tx.select().from(approvals).where(eq(approvals.id, approvalId)).for("update");
  if (approval.status === "expired") return "expired";
  if (approval.status !== "pending") return "already_decided";
  if (approval.expiresAt <= new Date()) {
    await expireApproval(tx, approvalId);
    return "expired";
  }

  const decided = { decidedBy: label, ...decidedBy, decidedAt: new Date() };
  const terms = termsSchema.parse(approval.details);
  const setGoodsPrice = (goodsKobo: number) =>
    tx
      .update(orders)
      .set({
        discountKobo: order.subtotalKobo - goodsKobo,
        totalKobo: goodsKobo + order.deliveryKobo,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, order.id));

  if (decision.type === "decline") {
    await tx.update(approvals).set({ status: "declined", ...decided }).where(eq(approvals.id, approvalId));
    // Take back a discount the owner refused, leaving the best price the agent may offer alone.
    if (terms.goodsKobo < terms.agentOfferKobo) await setGoodsPrice(terms.agentOfferKobo);
    await audit(tx, { workspaceId, actor: label, action: "approval.declined", target: approvalId });
    return "declined";
  }

  let counterGoodsKobo: number | null = null;
  if (decision.type === "counter") {
    const { limits } = await priceLines(tx, workspaceId, terms.lines);
    const price = decision.goodsKobo;
    if (!Number.isSafeInteger(price) || price < limits.floorKobo || price > limits.listKobo || price > order.subtotalKobo)
      throw new RuleError("price_out_of_range");
    counterGoodsKobo = price;
    await setGoodsPrice(price);
  }
  const rules = await getMoneyRules(tx, workspaceId);
  await tx
    .update(approvals)
    .set({ status: "approved", counterGoodsKobo, offerExpiresAt: minutesFromNow(rules.offerValidMinutes), ...decided })
    .where(eq(approvals.id, approvalId));
  await audit(tx, {
    workspaceId,
    actor: label,
    action: "approval.approved",
    target: approvalId,
    details: { goodsKobo: counterGoodsKobo ?? terms.goodsKobo, changedByOwner: counterGoodsKobo !== null },
  });
  return "approved";
}

/**
 * The only way to reach payment. In one step it uses the approval, holds the stock and fixes the price.
 * Bank details and Paystack links must only be produced after this succeeds, in the same transaction.
 */
export async function releasePayment(tx: Tx, input: { workspaceId: string; orderId: string }) {
  const { workspaceId, orderId } = input;
  const order = await lockOrder(tx, orderId);
  if (order.status !== "draft") throw new RuleError("order_not_editable");
  const approval = await usableApproval(tx, orderId, await currentTerms(tx, order));
  if (!approval?.offerExpiresAt) throw new RuleError("approval_required");

  await reserveStock(tx, order, approval.offerExpiresAt);
  await tx.update(approvals).set({ usedAt: new Date() }).where(eq(approvals.id, approval.id));
  await tx.update(orders).set({ status: "awaiting_payment", updatedAt: new Date() }).where(eq(orders.id, orderId));
  await enqueue(tx, "reservation.expire", { workspaceId, orderId }, { startAfter: approval.offerExpiresAt });
  await audit(tx, { workspaceId, actor: "agent", action: "payment.released", target: orderId, details: { approvalId: approval.id } });
  return { reference: order.reference, totalKobo: order.totalKobo, expiresAt: approval.offerExpiresAt };
}

export async function expireApproval(tx: Tx, approvalId: string) {
  const rows = await tx
    .update(approvals)
    .set({ status: "expired" })
    .where(and(eq(approvals.id, approvalId), eq(approvals.status, "pending"), sql`${approvals.expiresAt} <= clock_timestamp()`))
    .returning();
  for (const row of rows)
    await audit(tx, { workspaceId: row.workspaceId, actor: "system", action: "approval.expired", target: approvalId });
  return rows.length === 1;
}

/** Returns an unpaid order to draft when its offer ends, so it needs a fresh approval. */
export async function expireUnpaidOrder(tx: Tx, orderId: string) {
  const order = await lockOrder(tx, orderId);
  if (order.status !== "awaiting_payment") return false;
  const held = await tx.query.stockReservations.findFirst({
    where: (r, { and, eq, gt }) => and(eq(r.orderId, orderId), eq(r.status, "active"), gt(r.expiresAt, sql`clock_timestamp()`)),
  });
  if (held) return false; // A newer offer is still open.
  // Stage 4 must also check for a payment in progress here before letting go.
  await releaseStock(tx, orderId);
  await tx.update(orders).set({ status: "draft", updatedAt: new Date() }).where(eq(orders.id, orderId));
  await audit(tx, { workspaceId: order.workspaceId, actor: "system", action: "order.offer_ended", target: orderId });
  return true;
}

export async function countPending(tx: Tx) {
  return tx.$count(approvals, and(eq(approvals.status, "pending"), gt(approvals.expiresAt, sql`clock_timestamp()`)));
}

/** Requests with what the owner needs to decide: who, what, and how the price compares with their rules. */
export async function listApprovals(tx: Tx, options: { pending: boolean; limit: number }) {
  const waiting = and(eq(approvals.status, "pending"), gt(approvals.expiresAt, sql`clock_timestamp()`))!;
  const rows = await tx
    .select({ approval: approvals, order: orders, customer: customers.name })
    .from(approvals)
    .innerJoin(orders, eq(orders.id, approvals.orderId))
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .where(options.pending ? waiting : not(waiting))
    .orderBy(options.pending ? asc(approvals.expiresAt) : desc(approvals.createdAt))
    .limit(options.limit);
  const items = rows.length
    ? await tx.select().from(orderItems).where(inArray(orderItems.orderId, rows.map((row) => row.order.id)))
    : [];
  return rows.map(({ approval, order, customer }) => ({
    id: approval.id,
    // The background worker may not have marked a late request yet.
    status: approval.status === "pending" && !options.pending ? ("expired" as const) : approval.status,
    createdAt: approval.createdAt,
    decidedAt: approval.decidedAt,
    expiresAt: approval.expiresAt,
    goodsKobo: approval.counterGoodsKobo ?? termsSchema.parse(approval.details).goodsKobo,
    terms: termsSchema.parse(approval.details),
    order: { id: order.id, reference: order.reference },
    customer,
    items: items.filter((item) => item.orderId === order.id),
  }));
}
