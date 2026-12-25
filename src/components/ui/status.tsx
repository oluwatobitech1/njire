type Tone = "good" | "wait" | "info" | "bad" | "quiet";

const tones: Record<Tone, string> = {
  good: "bg-brand-soft text-brand-dark",
  wait: "bg-warn-soft text-warn",
  info: "bg-info-soft text-info",
  bad: "bg-danger-soft text-danger",
  quiet: "bg-canvas text-muted",
};

export function Status({ tone, children }: { tone: Tone; children: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-medium whitespace-nowrap ${tones[tone]}`}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

const orders = {
  draft: ["quiet", "Draft"],
  awaiting_payment: ["wait", "Awaiting payment"],
  paid: ["good", "Paid"],
  in_fulfilment: ["info", "Being packed"],
  delivered: ["good", "Delivered"],
  cancelled: ["bad", "Cancelled"],
} as const satisfies Record<string, readonly [Tone, string]>;
export type OrderStatus = keyof typeof orders;
export const orderStatusLabel = (status: OrderStatus) => orders[status][1];
export const OrderStatusBadge = ({ status }: { status: OrderStatus }) => <Status tone={orders[status][0]}>{orders[status][1]}</Status>;

const approvals = {
  pending: ["wait", "Waiting for you"],
  approved: ["good", "Approved"],
  declined: ["bad", "Declined"],
  expired: ["quiet", "Expired"],
  cancelled: ["quiet", "Order changed"],
} as const satisfies Record<string, readonly [Tone, string]>;
export const ApprovalStatusBadge = ({ status }: { status: keyof typeof approvals }) => (
  <Status tone={approvals[status][0]}>{approvals[status][1]}</Status>
);
