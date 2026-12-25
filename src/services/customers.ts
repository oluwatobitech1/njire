import { and, eq, inArray } from "drizzle-orm";
import type { Tx } from "@/db";
import * as t from "@/db/schema";
import { audit } from "./audit";
import { RuleError } from "./errors";

/** Removes a customer's personal details and chats, keeping the amounts and decisions a business must account for. */
export async function eraseCustomer(tx: Tx, input: { workspaceId: string; customerId: string; actor: string }) {
  const { workspaceId, customerId, actor } = input;
  const [customer] = await tx.select().from(t.customers).where(eq(t.customers.id, customerId)).for("update");
  if (!customer) throw new RuleError("not_found");
  const open = await tx
    .select({ id: t.orders.id })
    .from(t.orders)
    .where(and(eq(t.orders.customerId, customerId), inArray(t.orders.status, ["awaiting_payment", "paid", "in_fulfilment"])));
  if (open.length) throw new RuleError("order_in_progress");

  const theirChats = tx.select({ id: t.conversations.id }).from(t.conversations).where(eq(t.conversations.customerId, customerId));
  const theirOrders = tx.select({ id: t.orders.id }).from(t.orders).where(eq(t.orders.customerId, customerId));
  await tx.delete(t.outboundMessages).where(eq(t.outboundMessages.customerId, customerId));
  await tx.delete(t.outboundMessages).where(inArray(t.outboundMessages.orderId, theirOrders));
  await tx.delete(t.followUps).where(eq(t.followUps.customerId, customerId));
  await tx.delete(t.customerFacts).where(eq(t.customerFacts.customerId, customerId));
  await tx.delete(t.customerEvents).where(eq(t.customerEvents.customerId, customerId));
  await tx.delete(t.customerIdentities).where(eq(t.customerIdentities.customerId, customerId));
  await tx.delete(t.agentRuns).where(inArray(t.agentRuns.conversationId, theirChats));
  await tx.delete(t.messages).where(inArray(t.messages.conversationId, theirChats));
  await tx.update(t.conversations).set({ summary: "" }).where(eq(t.conversations.customerId, customerId));
  await tx.update(t.orders).set({ delivery: {} }).where(eq(t.orders.customerId, customerId));
  await tx
    .update(t.customers)
    .set({
      name: null,
      phone: null,
      email: null,
      location: null,
      summary: "",
      marketingConsentAt: null,
      marketingConsentSource: null,
      erasedAt: new Date(),
    })
    .where(eq(t.customers.id, customerId));
  await audit(tx, { workspaceId, actor, action: "customer.erased", target: customerId });
}
