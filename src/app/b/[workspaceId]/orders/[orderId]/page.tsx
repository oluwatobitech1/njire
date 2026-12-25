import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Form, Submit } from "@/components/form";
import { linkClass } from "@/components/styles";
import { Details, Page, Panel } from "@/components/ui/panel";
import { OrderStatusBadge } from "@/components/ui/status";
import { Table } from "@/components/ui/table";
import { customers, orders, payments, workspaces } from "@/db/schema";
import { formatDate, formatKobo } from "@/lib/format";
import { inWorkspace } from "@/lib/session";
import { nextStep, orderLines, type Delivery } from "@/services/orders";
import { moveOrder } from "../../actions";

export const metadata = { title: "Order" };

export default async function Order({ params }: PageProps<"/b/[workspaceId]/orders/[orderId]">) {
  const { workspaceId, orderId } = await params;
  if (!z.uuid().safeParse(orderId).success) notFound();
  const found = await inWorkspace(workspaceId, async (tx) => {
    const [row] = await tx
      .select({ order: orders, customer: customers })
      .from(orders)
      .innerJoin(customers, eq(customers.id, orders.customerId))
      .where(eq(orders.id, orderId));
    if (!row) return null;
    const [{ timezone }] = await tx.select({ timezone: workspaces.timezone }).from(workspaces).where(eq(workspaces.id, workspaceId));
    const [payment] = await tx.select().from(payments).where(eq(payments.orderId, orderId)).orderBy(desc(payments.createdAt)).limit(1);
    return { ...row, items: await orderLines(tx, orderId), payment, timezone };
  });
  if (!found) notFound();
  const { order, customer, items, payment, timezone } = found;
  const delivery = order.delivery as Delivery & { zone?: { name: string } };
  const next = nextStep[order.status as keyof typeof nextStep];
  return (
    <Page
      back={{ href: `/b/${workspaceId}/orders`, label: "Orders" }}
      title={order.reference}
      intro={`Created ${formatDate(order.createdAt, timezone)}`}
      badge={<OrderStatusBadge status={order.status} />}
      action={
        next && (
          <Form key={next} action={moveOrder.bind(null, workspaceId, orderId, next)}>
            <Submit>{next === "delivered" ? "Mark as delivered" : "Mark as being packed"}</Submit>
          </Form>
        )
      }
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel flush title="Items">
          <Table
            label="Items"
            columns={[{ label: "Product" }, { label: "Quantity", align: "right" }, { label: "Price", align: "right", wide: true }, { label: "Total", align: "right" }]}
            rows={items.map((item) => ({
              key: item.id,
              cells: [
                <div key="name">
                  {item.productName}
                  {item.variantName !== "Default" && <p className="text-sm text-muted">Size {item.variantName}</p>}
                </div>,
                item.quantity,
                formatKobo(item.unitPriceKobo),
                formatKobo(item.unitPriceKobo * item.quantity),
              ],
            }))}
          />
          <div className="ml-auto max-w-xs border-t border-line p-5 tabular-nums sm:border-t-0">
            <Details
              items={[
                ["Items", formatKobo(order.subtotalKobo)],
                ...(order.discountKobo ? [["Discount", `−${formatKobo(order.discountKobo)}`] as [string, string]] : []),
                ["Delivery", formatKobo(order.deliveryKobo)],
                ["Total", <strong key="total">{formatKobo(order.totalKobo)}</strong>],
              ]}
            />
          </div>
        </Panel>
        <div className="space-y-6">
          <Panel title="Customer">
            <Details
              items={[
                [
                  "Name",
                  customer.erasedAt ? (
                    "Details erased"
                  ) : (
                    <Link key="name" href={`/b/${workspaceId}/customers/${customer.id}`} className={linkClass}>
                      {customer.name ?? "Unknown"}
                    </Link>
                  ),
                ],
                ["Phone", delivery.phone ?? customer.phone ?? "Not given"],
              ]}
            />
          </Panel>
          <Panel title="Delivery">
            <Details
              items={[
                ["Address", delivery.address ?? "Not given"],
                ["Area", delivery.zone?.name ?? "Not chosen"],
                ...(delivery.notes ? [["Notes", delivery.notes] as [string, string]] : []),
              ]}
            />
          </Panel>
          <Panel title="Payment">
            {payment ? (
              <Details
                items={[
                  ["Method", payment.method === "paystack" ? "Paystack" : "Bank transfer"],
                  ["Received", payment.receivedKobo === null ? "Nothing yet" : formatKobo(payment.receivedKobo)],
                  ...(payment.confirmedAt ? [["Confirmed", formatDate(payment.confirmedAt, timezone)] as [string, string]] : []),
                ]}
              />
            ) : (
              <p className="text-muted">No payment yet.</p>
            )}
          </Panel>
        </div>
      </div>
    </Page>
  );
}
