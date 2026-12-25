import { and, asc, count, desc, eq, gte, inArray, sql, sum } from "drizzle-orm";
import type { Tx } from "@/db";
import * as t from "@/db/schema";

/** Statuses that mean the money has arrived. */
const paidStatuses = ["paid", "in_fulfilment", "delivered"] as const;
export const isPaid = (status: string) => (paidStatuses as readonly string[]).includes(status);

/** Sales for the last few days, counted by the business's own calendar. Days with no sales are included. */
export async function salesByDay(tx: Tx, timezone: string, days = 14) {
  const { rows } = await tx.execute<{ day: string; kobo: string; count: number }>(sql`
    SELECT to_char(d.day, 'YYYY-MM-DD') AS day, coalesce(sum(o.total_kobo), 0) AS kobo, count(o.id)::int AS count
    FROM generate_series((now() AT TIME ZONE ${timezone})::date - ${days - 1}::int, (now() AT TIME ZONE ${timezone})::date, interval '1 day') AS d(day)
    LEFT JOIN orders o ON (o.paid_at AT TIME ZONE ${timezone})::date = d.day::date AND o.status IN ('paid', 'in_fulfilment', 'delivered')
    GROUP BY d.day ORDER BY d.day`);
  return rows.map((row) => ({
    label: new Date(`${row.day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
    kobo: Number(row.kobo),
    count: row.count,
  }));
}

export async function topProducts(tx: Tx, limit = 5) {
  const units = sum(t.orderItems.quantity).mapWith(Number);
  return tx
    .select({ name: t.orderItems.productName, units })
    .from(t.orderItems)
    .innerJoin(t.orders, eq(t.orders.id, t.orderItems.orderId))
    .where(inArray(t.orders.status, [...paidStatuses]))
    .groupBy(t.orderItems.productName)
    .orderBy(desc(units), asc(t.orderItems.productName))
    .limit(limit);
}

export async function customersSince(tx: Tx, since: Date) {
  const [row] = await tx.select({ n: count() }).from(t.customers).where(gte(t.customers.firstSeenAt, since));
  return row.n;
}

export type OrderStatus = (typeof t.orderStatus.enumValues)[number];

export async function orderCounts(tx: Tx) {
  const rows = await tx.select({ status: t.orders.status, n: count() }).from(t.orders).groupBy(t.orders.status);
  return Object.fromEntries(rows.map((row) => [row.status, row.n])) as Partial<Record<OrderStatus, number>>;
}

export async function listOrders(tx: Tx, filter: { status?: OrderStatus; customerId?: string; limit: number }) {
  return tx
    .select({
      id: t.orders.id,
      reference: t.orders.reference,
      status: t.orders.status,
      totalKobo: t.orders.totalKobo,
      createdAt: t.orders.createdAt,
      customerId: t.orders.customerId,
      customer: t.customers.name,
      items: sql<string>`(SELECT string_agg(i.quantity || ' × ' || i.product_name || CASE WHEN i.variant_name = 'Default' THEN '' ELSE ' (' || i.variant_name || ')' END, ', ' ORDER BY i.product_name) FROM order_items i WHERE i.order_id = ${t.orders.id})`,
    })
    .from(t.orders)
    .innerJoin(t.customers, eq(t.customers.id, t.orders.customerId))
    .where(and(filter.status && eq(t.orders.status, filter.status), filter.customerId ? eq(t.orders.customerId, filter.customerId) : undefined))
    .orderBy(desc(t.orders.createdAt))
    .limit(filter.limit);
}

export async function listCustomers(tx: Tx, options: { search?: string; id?: string; limit: number }) {
  const paid = sql`${t.orders.status} IN ('paid', 'in_fulfilment', 'delivered')`;
  // Escaped so that a typed % or _ is matched as itself.
  const term = `%${(options.search ?? "").replace(/[\\%_]/g, "\\$&")}%`;
  return tx
    .select({
      customer: t.customers,
      orders: sql<number>`count(${t.orders.id}) FILTER (WHERE ${paid})::int`,
      spentKobo: sql<string>`coalesce(sum(${t.orders.totalKobo}) FILTER (WHERE ${paid}), 0)`.mapWith(Number),
    })
    .from(t.customers)
    .leftJoin(t.orders, eq(t.orders.customerId, t.customers.id))
    .where(
      and(
        sql`${t.customers.erasedAt} IS NULL`,
        options.id ? eq(t.customers.id, options.id) : undefined,
        options.search ? sql`(${t.customers.name} ILIKE ${term} OR ${t.customers.phone} ILIKE ${term})` : undefined,
      ),
    )
    .groupBy(t.customers.id)
    .orderBy(desc(t.customers.lastSeenAt))
    .limit(options.limit);
}
