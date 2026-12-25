import Link from "next/link";
import { readQuery, Search } from "@/components/search";
import { linkClass } from "@/components/styles";
import { Empty, Page, Panel } from "@/components/ui/panel";
import { Table } from "@/components/ui/table";
import { formatKobo, timeAgo } from "@/lib/format";
import { inWorkspace } from "@/lib/session";
import { listCustomers } from "@/services/insights";

export const metadata = { title: "Customers" };

export default async function Customers({ params, searchParams }: PageProps<"/b/[workspaceId]/customers">) {
  const { workspaceId } = await params;
  const search = readQuery((await searchParams).q);
  const customers = await inWorkspace(workspaceId, (tx) => listCustomers(tx, { search, limit: 100 }));
  const base = `/b/${workspaceId}/customers`;
  return (
    <Page title="Customers" intro="Everyone who has chatted with your business, most recent first.">
      <Panel flush>
        {(customers.length > 0 || search) && <Search label="Search name or phone" value={search} clear={base} />}
        {customers.length === 0 ? (
          search ? (
            <Empty title={`No customer matches “${search}”`}>Check the spelling, or search by phone number.</Empty>
          ) : (
            <Empty title="No customers yet">Your agent saves each customer here the first time they send a message.</Empty>
          )
        ) : (
          <Table
            label="Customers"
            columns={[{ label: "Customer" }, { label: "Last seen", wide: true }, { label: "Paid orders", align: "right", wide: true }, { label: "Total spent", align: "right" }]}
            rows={customers.map(({ customer, orders, spentKobo }) => ({
              key: customer.id,
              cells: [
                <div key="name">
                  <Link href={`${base}/${customer.id}`} className={linkClass}>
                    {customer.name ?? "Unknown"}
                  </Link>
                  <p className="text-sm text-muted">{customer.phone}</p>
                </div>,
                timeAgo(customer.lastSeenAt),
                orders,
                formatKobo(spentKobo),
              ],
            }))}
          />
        )}
        {customers.length === 100 && <p className="border-t border-line px-5 py-3 text-muted">Showing 100 customers. Search to find others.</p>}
      </Panel>
    </Page>
  );
}
