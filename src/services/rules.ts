import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/db";
import { workspaces } from "@/db/schema";

const kobo = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

/** Percentages are stored in basis points: 500 = 5%. */
export const discountLimitSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("percent"), basisPoints: z.number().int().min(0).max(10_000) }),
  z.object({ type: z.literal("amount"), kobo }),
]);
export type DiscountLimit = z.infer<typeof discountLimitSchema>;

const minutes = (fallback: number) => z.number().positive().max(7 * 24 * 60).default(fallback);

export const moneyRulesSchema = z.object({
  /** What the agent may give without asking. Nothing, until the owner sets it. */
  discountLimit: discountLimitSchema.default({ type: "amount", kobo: 0 }),
  approvalReminderMinutes: minutes(15),
  customerNoticeMinutes: minutes(60),
  approvalExpiryMinutes: minutes(24 * 60),
  /** How long an approved offer, and the stock held for it, stays valid. */
  offerValidMinutes: minutes(24 * 60),
});
export type MoneyRules = z.infer<typeof moneyRulesSchema>;

export async function getMoneyRules(tx: Tx, workspaceId: string): Promise<MoneyRules> {
  const [row] = await tx.select({ rules: workspaces.moneyRules }).from(workspaces).where(eq(workspaces.id, workspaceId));
  return moneyRulesSchema.parse(row?.rules ?? {});
}
