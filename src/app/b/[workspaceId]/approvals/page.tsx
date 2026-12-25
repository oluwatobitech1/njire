import Link from "next/link";
import { Field, Form, Submit } from "@/components/form";
import { linkClass, quietButtonClass } from "@/components/styles";
import { Modal } from "@/components/ui/modal";
import { Empty, Page, Panel } from "@/components/ui/panel";
import { ApprovalStatusBadge } from "@/components/ui/status";
import { Table } from "@/components/ui/table";
import { formatKobo, koboToInput, timeAgo } from "@/lib/format";
import { inWorkspace } from "@/lib/session";
import { listApprovals } from "@/services/approvals";
import { decide } from "../actions";

export const metadata = { title: "Approvals" };

export default async function Approvals({ params }: PageProps<"/b/[workspaceId]/approvals">) {
  const { workspaceId } = await params;
  const { pending, past, owner } = await inWorkspace(workspaceId, async (tx, { role }) => ({
    pending: await listApprovals(tx, { pending: true, limit: 50 }),
    past: await listApprovals(tx, { pending: false, limit: 50 }),
    owner: role === "owner",
  }));
  return (
    <Page title="Approvals" intro="A customer gets bank details or a payment link only after you approve their order here or on WhatsApp.">
      {pending.length === 0 ? (
        <Panel flush>
          <Empty title="Nothing is waiting for you">New requests appear here when a customer is ready to pay.</Empty>
        </Panel>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {pending.map((item) => {
            const { listKobo, agentOfferKobo, deliveryKobo } = item.terms;
            const off = listKobo - item.goodsKobo;
            return (
              <li key={item.id} className="flex flex-col rounded-lg border border-line bg-surface">
                <div className="flex-1 p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h2 className="truncate text-[1.0625rem] font-semibold">{item.customer ?? "A customer"}</h2>
                      <p className="text-[0.9375rem] text-muted">{timeAgo(item.createdAt)}</p>
                    </div>
                    <Link href={`/b/${workspaceId}/orders/${item.order.id}`} className={`${linkClass} text-[0.9375rem]`}>
                      {item.order.reference}
                    </Link>
                  </div>
                  <ul className="mt-4">
                    {item.items.map((line) => (
                      <li key={line.id}>
                        {line.quantity} × {line.productName}
                        {line.variantName !== "Default" && `, size ${line.variantName}`}
                      </li>
                    ))}
                  </ul>
                  <dl className="mt-4 space-y-1.5 border-t border-dashed border-line pt-4 tabular-nums">
                    <Line label="Full price" value={formatKobo(listKobo)} quiet />
                    {off > 0 && <Line label="Discount asked for" value={`−${formatKobo(off)}`} quiet />}
                    <Line label="Delivery" value={formatKobo(deliveryKobo)} quiet />
                    <Line label="Customer pays" value={formatKobo(item.goodsKobo + deliveryKobo)} />
                  </dl>
                  {item.goodsKobo < agentOfferKobo && (
                    <p className="mt-3 rounded-md bg-warn-soft px-3 py-2 text-[0.9375rem] text-warn">
                      This is more than your discount limit. Your agent would stop at {formatKobo(agentOfferKobo)}.
                    </p>
                  )}
                </div>
                {owner ? (
                  <div className="flex flex-wrap items-start gap-2 border-t border-line p-4">
                    <Form action={decide.bind(null, workspaceId, item.id, "approve")}>
                      <Submit busy="Approving…">Approve</Submit>
                    </Form>
                    <Modal trigger="Change price" triggerClass={quietButtonClass} title="Approve at a different price">
                      <Form action={decide.bind(null, workspaceId, item.id, "counter")}>
                        <p className="text-muted">
                          {item.customer ?? "The customer"} asked to pay {formatKobo(item.goodsKobo)}. Delivery of {formatKobo(deliveryKobo)} is added on top.
                        </p>
                        <Field id={`goods-${item.id}`} label="New price, before delivery (₦)" name="goods" inputMode="decimal" defaultValue={koboToInput(agentOfferKobo)} />
                        <Submit busy="Approving…">Approve this price</Submit>
                      </Form>
                    </Modal>
                    <Modal trigger="Decline" triggerClass={quietButtonClass} title="Decline this order?">
                      <Form action={decide.bind(null, workspaceId, item.id, "decline")}>
                        <p className="text-muted">The customer will not get payment details. Any discount above your limit is taken back.</p>
                        <Submit busy="Declining…" danger>
                          Decline order
                        </Submit>
                      </Form>
                    </Modal>
                  </div>
                ) : (
                  <p className="border-t border-line p-4 text-muted">Only the business owner can answer this.</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {past.length > 0 && (
        <Panel flush title="Past decisions" className="mt-6">
          <Table
            label="Past decisions"
            columns={[{ label: "Customer" }, { label: "Order", wide: true }, { label: "Decision" }, { label: "Price", align: "right" }]}
            rows={past.map((item) => ({
              key: item.id,
              cells: [
                <div key="customer">
                  {item.customer ?? "Unknown"}
                  <p className="text-sm text-muted">{timeAgo(item.decidedAt ?? item.createdAt)}</p>
                </div>,
                <Link key="order" href={`/b/${workspaceId}/orders/${item.order.id}`} className={linkClass}>
                  {item.order.reference}
                </Link>,
                <ApprovalStatusBadge key="status" status={item.status} />,
                formatKobo(item.goodsKobo + item.terms.deliveryKobo),
              ],
            }))}
          />
        </Panel>
      )}
    </Page>
  );
}

function Line({ label, value, quiet }: { label: string; value: string; quiet?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${quiet ? "text-[0.9375rem] text-muted" : "pt-1 text-lg font-semibold"}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
