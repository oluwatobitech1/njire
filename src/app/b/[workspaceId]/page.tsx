import Link from "next/link";
import { Form, Submit } from "@/components/form";
import { OrderCell } from "@/components/order-cell";
import { quietButtonClass } from "@/components/styles";
import { BarChart } from "@/components/ui/bar-chart";
import { Icon } from "@/components/ui/icons";
import { Empty, Page, Panel, Stats } from "@/components/ui/panel";
import { OrderStatusBadge } from "@/components/ui/status";
import { Table } from "@/components/ui/table";
import { env } from "@/lib/env";
import { formatKobo } from "@/lib/format";
import { inWorkspace } from "@/lib/session";
import { countPending } from "@/services/approvals";
import { customersSince, listOrders, orderCounts, salesByDay, topProducts } from "@/services/insights";
import { setupProgress } from "@/services/setup";
import { loadSamples } from "./actions";

const steps = [
  ["profile", "Business details", "Address and opening hours", "/settings/business"],
  ["products", "Products", "Prices, sizes and stock", "/products"],
  ["delivery", "Delivery", "Areas and fees", "/settings/delivery"],
  ["people", "People", "Who approves payments, and who packs orders", "/settings/people"],
  ["money", "Money rules", "Discount limit and bank account", "/settings/money"],
] as const;

export const metadata = { title: "Home" };

export default async function Home({ params }: PageProps<"/b/[workspaceId]">) {
  const { workspaceId } = await params;
  const base = `/b/${workspaceId}`;
  const { workspace, done, owner, sales, top, orders, counts, newCustomers, pending } = await inWorkspace(workspaceId, async (tx, { role }) => {
    const setup = await setupProgress(tx, workspaceId);
    const fortnight = new Date();
    fortnight.setDate(fortnight.getDate() - 14);
    return {
      ...setup,
      owner: role === "owner",
      sales: await salesByDay(tx, setup.workspace.timezone),
      top: await topProducts(tx),
      orders: await listOrders(tx, { limit: 6 }),
      counts: await orderCounts(tx),
      newCustomers: await customersSince(tx, fortnight),
      pending: await countPending(tx),
    };
  });
  const left = steps.filter(([key]) => !done[key]).length;
  const paidOrders = sales.reduce((n, day) => n + day.count, 0);
  const total = sales.reduce((n, day) => n + day.kobo, 0);
  const mostUnits = Math.max(1, ...top.map((product) => product.units));

  return (
    <Page title={left ? `Set up ${workspace.name}` : "Home"} intro={left ? undefined : "The last 14 days at a glance."}>
      <div className="space-y-6">
        {left > 0 && (
          <Panel
            flush
            title={`${steps.length - left} of ${steps.length} steps done`}
            intro="Your agent uses these details to answer customers, so finish them before you connect your chats."
          >
            <ol className="divide-y divide-line border-t border-line">
              {steps.map(([key, title, detail, href]) => (
                <li key={key}>
                  <Link href={base + href} className="group flex items-center gap-4 px-5 py-3 hover:bg-canvas/60">
                    <span
                      aria-hidden
                      className={`grid size-6 shrink-0 place-items-center rounded-full border ${done[key] ? "border-brand bg-brand text-white" : "border-muted/60"}`}
                    >
                      {done[key] && <Icon name="check" size={14} strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block font-medium group-hover:underline ${done[key] ? "text-muted" : ""}`}>{title}</span>
                      {!done[key] && <span className="text-[0.9375rem] text-muted">{detail}</span>}
                    </span>
                    <span className="text-[0.9375rem] text-muted">{done[key] ? "Done" : "To do"}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </Panel>
        )}

        {pending > 0 && (
          <Link
            href={`${base}/approvals`}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-warn-soft px-5 py-4 text-warn hover:underline focus-visible:outline-2 focus-visible:outline-warn"
          >
            <Icon name="approvals" />
            <span className="flex-1 font-semibold">
              {pending} {pending === 1 ? "customer is" : "customers are"} waiting for {owner ? "your" : "the owner’s"} approval to pay
            </span>
            <span>Review</span>
          </Link>
        )}

        {orders.length === 0 ? (
          <Panel flush>
            <Empty
              title="No orders yet"
              action={
                owner &&
                env().PREVIEW_MODE === "yes" && (
                  <Form action={loadSamples.bind(null, workspaceId)}>
                    <Submit busy="Adding…">Add sample data</Submit>
                  </Form>
                )
              }
            >
              Sales, orders and customers appear here once your agent starts selling.
            </Empty>
          </Panel>
        ) : (
          <>
            <Stats
              items={[
                { label: "Sales", value: formatKobo(total), note: "Last 14 days" },
                { label: "Paid orders", value: String(paidOrders), note: paidOrders ? `${formatKobo(Math.round(total / paidOrders / 100) * 100)} on average` : undefined },
                { label: "To pack or deliver", value: String((counts.paid ?? 0) + (counts.in_fulfilment ?? 0)), note: `${counts.awaiting_payment ?? 0} awaiting payment` },
                { label: "New customers", value: String(newCustomers), note: "Last 14 days" },
              ]}
            />
            <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <Panel title="Sales each day" intro="Paid orders, including delivery.">
                {paidOrders ? <BarChart label="Sales each day" bars={sales} /> : <p className="py-16 text-center text-muted">No paid orders in the last 14 days.</p>}
              </Panel>
              <Panel title="Best sellers" intro="Units sold, all time.">
                {top.length === 0 ? (
                  <p className="py-16 text-center text-muted">Nothing sold yet.</p>
                ) : (
                  <ol className="space-y-4">
                    {top.map((product) => (
                      <li key={product.name}>
                        <div className="flex justify-between gap-4">
                          <span className="truncate">{product.name}</span>
                          <span className="font-medium tabular-nums">{product.units}</span>
                        </div>
                        <div aria-hidden className="mt-1.5 h-1.5 rounded-full bg-canvas">
                          <div className="h-full rounded-full bg-brand" style={{ width: `${(product.units / mostUnits) * 100}%` }} />
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </Panel>
            </div>
            <Panel
              flush
              title="Recent orders"
              action={
                <Link href={`${base}/orders`} className={`${quietButtonClass} py-1.5`}>
                  See all orders
                </Link>
              }
            >
              <Table
                label="Recent orders"
                columns={[{ label: "Order" }, { label: "Customer", wide: true }, { label: "Status", wide: true }, { label: "Total", align: "right" }]}
                rows={orders.map((order) => ({
                  key: order.id,
                  cells: [
                    <OrderCell key="order" base={base} order={order} />,
                    order.customer ?? "Unknown",
                    <OrderStatusBadge key="status" status={order.status} />,
                    formatKobo(order.totalKobo),
                  ],
                }))}
              />
            </Panel>
          </>
        )}
      </div>
    </Page>
  );
}
