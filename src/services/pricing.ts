import type { DiscountLimit } from "./rules";

export type PriceLine = { listKobo: number; floorKobo: number; quantity: number; limit: DiscountLimit };

/** Totals for the goods in an order, before delivery. */
export type PriceLimits = {
  listKobo: number;
  /** The lowest total the agent may offer without asking. */
  agentKobo: number;
  /** The lowest total anyone may approve. Never show this to a customer or the AI. */
  floorKobo: number;
};

function safe(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError("Money must be a whole number of kobo");
  return value;
}

function lowestAgentUnit({ listKobo, floorKobo, limit }: PriceLine) {
  const discount = limit.type === "percent" ? Math.floor(safe(listKobo * limit.basisPoints) / 10_000) : limit.kobo;
  // Round up to a whole naira, so rounding never gives away more than the limit.
  const offer = Math.ceil(Math.max(0, listKobo - discount) / 100) * 100;
  return Math.min(listKobo, Math.max(floorKobo, offer));
}

export function priceLimits(lines: PriceLine[]): PriceLimits {
  const total = (unit: (line: PriceLine) => number) =>
    safe(lines.reduce((sum, line) => sum + safe(safe(unit(line)) * line.quantity), 0));
  return {
    listKobo: total((line) => line.listKobo),
    agentKobo: total(lowestAgentUnit),
    floorKobo: total((line) => line.floorKobo),
  };
}

export type OfferVerdict = "list_price" | "within_limit" | "needs_owner" | "refused";

/** Decides what a requested price means. The AI passes the request in; it never decides the result. */
export function judgeOffer(limits: PriceLimits, requestedKobo?: number): { verdict: OfferVerdict; goodsKobo: number } {
  if (requestedKobo === undefined) return { verdict: "list_price", goodsKobo: limits.listKobo };
  safe(requestedKobo);
  if (requestedKobo >= limits.listKobo) return { verdict: "list_price", goodsKobo: limits.listKobo };
  if (requestedKobo >= limits.agentKobo) return { verdict: "within_limit", goodsKobo: requestedKobo };
  if (requestedKobo >= limits.floorKobo) return { verdict: "needs_owner", goodsKobo: requestedKobo };
  return { verdict: "refused", goodsKobo: limits.agentKobo };
}
