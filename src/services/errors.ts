export type RuleCode =
  | "not_found"
  | "product_unavailable"
  | "out_of_stock"
  | "invalid_quantity"
  | "order_not_editable"
  | "delivery_incomplete"
  | "prices_changed"
  | "approval_required"
  | "owner_declined"
  | "not_authorised"
  | "price_out_of_range"
  | "order_in_progress";

/** A business rule said no. The code is safe to show the agent; it never contains secret limits. */
export class RuleError extends Error {
  constructor(readonly code: RuleCode) {
    super(code);
    this.name = "RuleError";
  }
}
