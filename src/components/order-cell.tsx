import Link from "next/link";
import { timeAgo } from "@/lib/format";
import { linkClass } from "./styles";
import { OrderStatusBadge, type OrderStatus } from "./ui/status";

/** The first cell of every order table. On phones it also carries the status, so the total always fits. */
export function OrderCell({ base, order }: { base: string; order: { id: string; reference: string; createdAt: Date; status: OrderStatus } }) {
  return (
    <>
      <Link href={`${base}/orders/${order.id}`} className={`${linkClass} whitespace-nowrap`}>
        {order.reference}
      </Link>
      <p className="text-sm text-muted">{timeAgo(order.createdAt)}</p>
      <div className="mt-1.5 md:hidden">
        <OrderStatusBadge status={order.status} />
      </div>
    </>
  );
}
