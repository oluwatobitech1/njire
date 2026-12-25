import { asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { z } from "zod";
import { OrderCell } from "@/components/order-cell";
import { Details, Empty, Page, Panel } from "@/components/ui/panel";
import { OrderStatusBadge } from "@/components/ui/status";
import { Table } from "@/components/ui/table";
import { customerEvents, customerFacts } from "@/db/schema";
import { formatKobo, timeAgo } from "@/lib/format";
import { inWorkspace } from "@/lib/session";
import { listCustomers, listOrders } from "@/services/insights";

const kinds = { birthday: "Birthday", anniversary: "Anniversary", payday: "Payday", other: "Date" };
const dayName = (month: number, day: number) =>
  new Date(Date.UTC(2000, month - 1, day)).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

export const metadata = { title: "Customer" };

export default async function Customer({ params }: PageProps<"/b/[workspaceId]/customers/[customerId]">) {
  const { workspaceId, customerId } = await params;
  if (!z.uuid().safeParse(customerId).success) notFound();
  const { found, facts, events, orders } = await inWorkspace(workspaceId, async (tx) => ({
    found: (await listCustomers(tx, { id: customerId, limit: 1 }))[0],
    facts: await tx.select().from(customerFacts).where(eq(customerFacts.customerId, customerId)).orderBy(asc(customerFacts.createdAt)),
    events: await tx.select().from(customerEvents).where(eq(customerEvents.customerId, customerId)).orderBy(asc(customerEvents.month)),
    orders: await listOrders(tx, { customerId, limit: 50 }),
  }));
  if (!found) notFound();
  const { customer, orders: paid, spentKobo } = found;
  return (
    <Page back={{ href: `/b/${workspaceId}/customers`, label: "Customers" }} title={customer.name ?? "Unknown customer"} intro={`Last seen ${timeAgo(customer.lastSeenAt).toLowerCase()}`}>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          <Panel title="Details">
            <Details
              items={[
                ["Phone", customer.phone ?? "Not given"],
                ["Location", customer.location ?? "Not given"],
                ["Paid orders", paid],
                ["Total spent", formatKobo(spentKobo)],
              ]}
            />
          </Panel>
          <Panel title="Remembered" intro="Picked up from chats, and used in later ones.">
            {facts.length + events.length === 0 ? (
              <p className="text-muted">Nothing yet.</p>
            ) : (
              <ul className="space-y-2">
                {events.map((event) => (
                  <li key={event.id}>
                    {event.label ?? kinds[event.kind]}: {dayName(event.month, event.day)}
                    {!event.confirmedAt && <span className="text-muted"> (not confirmed)</span>}
                  </li>
                ))}
                {facts.map((fact) => (
                  <li key={fact.id}>{fact.value}</li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <Panel flush title="Orders">
          {orders.length === 0 ? (
            <Empty title="No orders yet">Orders from this customer will be listed here.</Empty>
          ) : (
            <Table
              label="Orders"
              columns={[{ label: "Order" }, { label: "Items", wide: true }, { label: "Status", wide: true }, { label: "Total", align: "right" }]}
              rows={orders.map((order) => ({
                key: order.id,
                cells: [
                  <OrderCell key="order" base={`/b/${workspaceId}`} order={order} />,
                  <span key="items" className="text-muted">
                    {order.items}
                  </span>,
                  <OrderStatusBadge key="status" status={order.status} />,
                  formatKobo(order.totalKobo),
                ],
              }))}
            />
          )}
        </Panel>
      </div>
    </Page>
  );
}
