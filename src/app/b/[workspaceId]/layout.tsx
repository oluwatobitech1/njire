import { eq } from "drizzle-orm";
import { Shell } from "@/components/shell";
import { workspaces } from "@/db/schema";
import { formatKobo, timeAgo } from "@/lib/format";
import { inWorkspace, requireUser } from "@/lib/session";
import { countPending, listApprovals } from "@/services/approvals";

export default async function WorkspaceLayout({ children, params }: LayoutProps<"/b/[workspaceId]">) {
  const { workspaceId } = await params;
  const user = await requireUser();
  const { business, role, waiting, waitingCount } = await inWorkspace(workspaceId, async (tx, { role }) => {
    const [business] = await tx.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.id, workspaceId));
    return { business, role, waiting: await listApprovals(tx, { pending: true, limit: 5 }), waitingCount: await countPending(tx) };
  });
  return (
    <Shell
      base={`/b/${workspaceId}`}
      business={business.name}
      user={{ name: user.name, email: user.email, role }}
      waitingCount={waitingCount}
      waiting={waiting.map((item) => ({
        id: item.id,
        text: `${item.customer ?? "A customer"}, ${formatKobo(item.goodsKobo + item.terms.deliveryKobo)}`,
        when: timeAgo(item.createdAt),
      }))}
    >
      {children}
    </Shell>
  );
}
