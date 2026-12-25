import { eq } from "drizzle-orm";
import { Nav } from "@/components/nav";
import { workspaces } from "@/db/schema";
import { inWorkspace } from "@/lib/session";

export default async function WorkspaceLayout({ children, params }: LayoutProps<"/b/[workspaceId]">) {
  const { workspaceId } = await params;
  const [business] = await inWorkspace(workspaceId, (tx) =>
    tx.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.id, workspaceId)),
  );
  return (
    <div className="min-h-dvh md:flex">
      <Nav base={`/b/${workspaceId}`} business={business.name} />
      <main className="w-full max-w-5xl px-5 py-8 md:px-10 md:py-10">{children}</main>
    </div>
  );
}
