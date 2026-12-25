import { and, eq } from "drizzle-orm";
import { withWorkspace, type Tx } from "@/db";
import { approvals, channels, conversations, customerIdentities } from "@/db/schema";
import { expireApproval, expireUnpaidOrder, messageApprovers } from "@/services/approvals";
import { queueMessage } from "@/services/outbound";
import type { Jobs } from "./queue";

async function stillPending(tx: Tx, approvalId: string) {
  const [approval] = await tx.select().from(approvals).where(eq(approvals.id, approvalId)).for("share");
  return approval?.status === "pending" && approval.expiresAt > new Date() ? approval : undefined;
}

/** Every handler may run more than once, so each one checks the current state first. */
export const handlers: { [N in keyof Jobs]: (data: Jobs[N]) => Promise<void> } = {
  "approval.remind": ({ workspaceId, approvalId }) =>
    withWorkspace(workspaceId, async (tx) => {
      const approval = await stillPending(tx, approvalId);
      if (approval) await messageApprovers(tx, approval, "approval_reminder");
    }),

  "approval.tell_customer": ({ workspaceId, approvalId }) =>
    withWorkspace(workspaceId, async (tx) => {
      const approval = await stillPending(tx, approvalId);
      if (!approval) return;
      const [chat] = await tx
        .select({ customerId: conversations.customerId, channel: channels.type, recipient: customerIdentities.externalId })
        .from(conversations)
        .innerJoin(channels, eq(channels.id, conversations.channelId))
        .innerJoin(
          customerIdentities,
          and(eq(customerIdentities.customerId, conversations.customerId), eq(customerIdentities.channelType, channels.type)),
        )
        .where(eq(conversations.id, approval.conversationId))
        .limit(1);
      if (!chat) return;
      await queueMessage(tx, {
        workspaceId,
        kind: "customer_notice",
        channel: chat.channel,
        recipient: chat.recipient,
        payload: { notice: "approval_delayed" },
        dedupeKey: `approval_delayed:${approvalId}`,
        customerId: chat.customerId,
        orderId: approval.orderId,
        approvalId,
      });
    }),

  "approval.expire": ({ workspaceId, approvalId }) =>
    withWorkspace(workspaceId, async (tx) => {
      await expireApproval(tx, approvalId);
    }),

  "reservation.expire": ({ workspaceId, orderId }) =>
    withWorkspace(workspaceId, async (tx) => {
      await expireUnpaidOrder(tx, orderId);
    }),
};
