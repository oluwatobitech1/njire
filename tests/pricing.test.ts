import { describe, expect, it } from "vitest";
import { judgeOffer, priceLimits, type PriceLine } from "@/services/pricing";

const naira = (n: number) => n * 100;
const gown: PriceLine = {
  listKobo: naira(40_000),
  floorKobo: naira(35_000),
  quantity: 1,
  limit: { type: "percent", basisPoints: 500 },
};

describe("discount rules", () => {
  it("matches the example in the brief: ₦40,000 list price, 5% limit, ₦38,000 agent offer", () => {
    expect(priceLimits([gown])).toEqual({ listKobo: naira(40_000), agentKobo: naira(38_000), floorKobo: naira(35_000) });
  });

  it.each([
    [undefined, "list_price", 40_000],
    [45_000, "list_price", 40_000],
    [39_000, "within_limit", 39_000],
    [38_000, "within_limit", 38_000],
    [37_999, "needs_owner", 37_999],
    [35_000, "needs_owner", 35_000],
    [34_999, "refused", 38_000],
    [0, "refused", 38_000],
  ])("a request for ₦%s is %s at ₦%s", (asked, verdict, price) => {
    const result = judgeOffer(priceLimits([gown]), asked === undefined ? undefined : naira(asked));
    expect(result).toEqual({ verdict, goodsKobo: naira(price) });
  });

  it("never lets a large discount limit go below the lowest price", () => {
    const generous = { ...gown, limit: { type: "amount", kobo: naira(30_000) } } as const;
    expect(priceLimits([generous]).agentKobo).toBe(naira(35_000));
  });

  it("applies each product's own limit across a mixed order", () => {
    const shoes = { listKobo: naira(10_000), floorKobo: naira(9_000), quantity: 2, limit: { type: "amount", kobo: naira(500) } } as const;
    expect(priceLimits([gown, shoes])).toEqual({
      listKobo: naira(60_000),
      agentKobo: naira(38_000 + 2 * 9_500),
      floorKobo: naira(53_000),
    });
  });

  it("holds for thousands of random prices", () => {
    let seed = 7;
    const random = (max: number) => (seed = (seed * 48_271) % 2_147_483_647) % max;
    for (let i = 0; i < 5000; i++) {
      const listKobo = 1 + random(10_000_000);
      const floorKobo = 1 + random(listKobo);
      const basisPoints = random(10_001);
      const quantity = 1 + random(5);
      const limits = priceLimits([{ listKobo, floorKobo, quantity, limit: { type: "percent", basisPoints } }]);
      expect(limits.agentKobo).toBeGreaterThanOrEqual(limits.floorKobo);
      expect(limits.agentKobo).toBeLessThanOrEqual(limits.listKobo);
      expect(limits.listKobo - limits.agentKobo).toBeLessThanOrEqual((limits.listKobo * basisPoints) / 10_000);
      const { verdict, goodsKobo } = judgeOffer(limits, random(limits.listKobo * 2));
      expect(goodsKobo).toBeGreaterThanOrEqual(limits.floorKobo);
      if (verdict !== "needs_owner") expect(goodsKobo).toBeGreaterThanOrEqual(limits.agentKobo);
    }
  });

  it("rejects amounts that are not whole, positive numbers", () => {
    for (const bad of [-1, 1.5, NaN, Infinity]) expect(() => judgeOffer(priceLimits([gown]), bad)).toThrow(RangeError);
  });
});
