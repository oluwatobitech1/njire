import Link from "next/link";
import { Page } from "@/components/page";
import { inWorkspace } from "@/lib/session";
import { setupProgress } from "@/services/setup";

const steps = [
  ["profile", "Business details", "Address and opening hours", "/settings/business"],
  ["products", "Products", "Prices, sizes and stock", "/products"],
  ["delivery", "Delivery", "Areas you deliver to, and the fee for each", "/settings/delivery"],
  ["people", "People", "Who approves payments, and who packs orders", "/settings/people"],
  ["money", "Money rules", "Your discount limit and bank account", "/settings/money"],
] as const;

export default async function Setup({ params }: PageProps<"/b/[workspaceId]">) {
  const { workspaceId } = await params;
  const { workspace, done } = await inWorkspace(workspaceId, (tx) => setupProgress(tx, workspaceId));
  const left = steps.filter(([key]) => !done[key]).length;
  return (
    <Page
      title={left ? `Set up ${workspace.name}` : `${workspace.name} is set up`}
      intro={left ? `${left} of ${steps.length} steps left before your agent can be connected.` : "Your agent has the business details it needs. Connecting it to your chats comes next."}
    >
      <ol className="divide-y divide-line border-y border-line">
        {steps.map(([key, title, detail, href]) => (
          <li key={key}>
            <Link href={`/b/${workspaceId}${href}`} className="group flex items-center gap-4 py-4">
              <span
                aria-hidden
                className={`grid size-7 shrink-0 place-items-center rounded-full border text-sm ${done[key] ? "border-brand bg-brand text-white" : "border-muted"}`}
              >
                {done[key] && "✓"}
              </span>
              <span className="flex-1">
                <span className="block font-medium group-hover:underline">{title}</span>
                <span className="text-muted">{detail}</span>
              </span>
              <span className={done[key] ? "text-brand" : "text-muted"}>{done[key] ? "Done" : "To do"}</span>
            </Link>
          </li>
        ))}
      </ol>
    </Page>
  );
}
