import Link from "next/link";
import { OrderCell } from "@/components/order-cell";
import { Empty, Page, Panel } from "@/components/ui/panel";
import { OrderStatusBadge, orderStatusLabel, type OrderStatus } from "@/components/ui/status";
import { Table } from "@/components/ui/table";
import { formatKobo } from "@/lib/format";
import { inWorkspace } from "@/lib/session";
import { listOrders, orderCounts } from "@/services/insights";

const filters: OrderStatus[] = ["paid", "in_fulfilment", "awaiting_payment", "delivered", "draft", "cancelled"];

export const metadata = { title: "Orders" };

export default async function Orders({ params, searchParams }: PageProps<"/b/[workspaceId]/orders">) {
  const { workspaceId } = await params;
  const asked = (await searchParams).status;
  const status = filters.find((filter) => filter === asked);
  const { orders, counts } = await inWorkspace(workspaceId, async (tx) => ({
    orders: await listOrders(tx, { status, limit: 100 }),
    counts: await orderCounts(tx),
  }));
  const base = `/b/${workspaceId}/orders`;
  const all = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return (
    <Page title="Orders" intro="Everything your agent has sold, and what still needs packing.">
      {all === 0 ? (
        <Panel flush>
          <Empty title="No orders yet">Orders appear here as soon as a customer agrees to buy.</Empty>
        </Panel>
      ) : (
        <Panel flush>
          <nav aria-label="Filter orders" className="flex gap-1.5 overflow-x-auto px-4 py-3">
            <Filter href={base} active={!status} label="All" count={all} />
            {filters
              .filter((filter) => counts[filter] || filter === status)
              .map((filter) => (
                <Filter key={filter} href={`${base}?status=${filter}`} active={filter === status} label={orderStatusLabel(filter)} count={counts[filter] ?? 0} />
              ))}
          </nav>
          {orders.length === 0 ? (
            <Empty title="No orders here">No order has this status now.</Empty>
          ) : (
            <Table
              label="Orders"
              columns={[{ label: "Order" }, { label: "Customer", wide: true }, { label: "Items", wide: true }, { label: "Status", wide: true }, { label: "Total", align: "right" }]}
              rows={orders.map((order) => ({
                key: order.id,
                cells: [
                  <OrderCell key="order" base={`/b/${workspaceId}`} order={order} />,
                  order.customer ?? "Unknown",
                  <span key="items" className="text-muted">
                    {order.items}
                  </span>,
                  <OrderStatusBadge key="status" status={order.status} />,
                  formatKobo(order.totalKobo),
                ],
              }))}
            />
          )}
          {all > 100 && !status && <p className="border-t border-line px-5 py-3 text-muted">Showing the latest 100 orders.</p>}
        </Panel>
      )}
    </Page>
  );
}

function Filter({ href, active, label, count }: { href: string; active: boolean; label: string; count: number }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`rounded-full px-3 py-1 text-[0.9375rem] whitespace-nowrap ${active ? "bg-forest text-white" : "text-muted hover:bg-canvas hover:text-ink"}`}
    >
      {label} <span className="tabular-nums opacity-75">{count}</span>
    </Link>
  );
}
