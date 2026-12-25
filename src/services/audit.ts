import type { Tx } from "@/db";
import { auditLog } from "@/db/schema";

/** Keep names, phone numbers and bank details out of `details`: this log cannot be erased. */
export async function audit(
  tx: Tx,
  entry: { workspaceId: string; actor: string; action: string; target: string; details?: Record<string, unknown> },
) {
  await tx.insert(auditLog).values(entry);
}
