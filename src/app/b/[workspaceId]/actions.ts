"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/components/form";
import { env } from "@/lib/env";
import { parseNaira } from "@/lib/format";
import { inWorkspace } from "@/lib/session";
import { decideApproval, type Decision } from "@/services/approvals";
import { RuleError } from "@/services/errors";
import { advanceOrder } from "@/services/orders";
import { addSampleData } from "@/services/sample";

const done = { approved: "Approved", declined: "Declined" } as const;
const late = {
  already_decided: "This request was already answered, or the order changed.",
  expired: "This request has expired. The customer needs to ask again.",
} as const;

export async function decide(workspaceId: string, approvalId: string, choice: Decision["type"], _: FormState, form: FormData): Promise<FormState> {
  if (!z.uuid().safeParse(approvalId).success) return { errors: { form: "This request no longer exists." } };
  let decision: Decision;
  if (choice === "counter") {
    const typed = String(form.get("goods") ?? "");
    const goodsKobo = parseNaira(typed);
    if (goodsKobo === null) return { errors: { goods: "Enter an amount like 38,000" }, values: { goods: typed } };
    decision = { type: "counter", goodsKobo };
  } else decision = { type: choice === "approve" ? "approve" : "decline" };

  try {
    const result = await inWorkspace(workspaceId, (tx, { userId }) =>
      decideApproval(tx, { workspaceId, approvalId, decider: { userId }, decision }),
    );
    revalidatePath(`/b/${workspaceId}`, "layout");
    if (result === "approved" || result === "declined") return { message: choice === "counter" ? "New price approved" : done[result] };
    return { errors: { form: late[result] } };
  } catch (error) {
    if (!(error instanceof RuleError)) throw error;
    if (error.code === "price_out_of_range")
      return { errors: { goods: "Choose a price between your lowest price and the full price" }, values: { goods: String(form.get("goods") ?? "") } };
    if (error.code === "not_authorised") return { errors: { form: "Only the business owner can answer this." } };
    return { errors: { form: "This order has changed. Refresh the page and check it again." } };
  }
}

export async function moveOrder(workspaceId: string, orderId: string, to: "in_fulfilment" | "delivered"): Promise<FormState> {
  if (!z.uuid().safeParse(orderId).success || !["in_fulfilment", "delivered"].includes(to)) return { errors: { form: "This order no longer exists." } };
  const moved = await inWorkspace(workspaceId, (tx, { userId }) => advanceOrder(tx, { workspaceId, orderId, to, actor: `user:${userId}` }));
  revalidatePath(`/b/${workspaceId}`, "layout");
  if (!moved) return { errors: { form: "This order has already moved on. Refresh the page." } };
  return { message: to === "delivered" ? "Marked as delivered" : "Marked as being packed" };
}

/** Test sites only. The check is on the server, so a live site can never be filled with made-up sales. */
export async function loadSamples(workspaceId: string): Promise<FormState> {
  if (env().PREVIEW_MODE !== "yes") return { errors: { form: "Sample data is only for test sites." } };
  const added = await inWorkspace(workspaceId, async (tx, { role }) => role === "owner" && addSampleData(tx, workspaceId));
  revalidatePath(`/b/${workspaceId}`, "layout");
  return added ? { message: "Sample data added" } : { errors: { form: "This business already has orders." } };
}
