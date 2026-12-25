import type { Tx } from "@/db";
import { outboundMessages } from "@/db/schema";

type NewMessage = Pick<
  typeof outboundMessages.$inferInsert,
  "workspaceId" | "kind" | "channel" | "recipient" | "payload" | "dedupeKey" | "customerId" | "orderId" | "approvalId" | "followUpId"
>;

/** Records a message to send. Returns false if the same message was already recorded. */
export async function queueMessage(tx: Tx, message: NewMessage) {
  const rows = await tx
    .insert(outboundMessages)
    .values(message)
    .onConflictDoNothing({ target: [outboundMessages.workspaceId, outboundMessages.dedupeKey] })
    .returning({ id: outboundMessages.id });
  return rows.length === 1;
}
