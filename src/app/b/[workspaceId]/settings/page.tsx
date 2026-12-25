import { redirect } from "next/navigation";

export default async function Settings({ params }: PageProps<"/b/[workspaceId]/settings">) {
  redirect(`/b/${(await params).workspaceId}/settings/business`);
}
