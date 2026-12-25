import { Tabs } from "@/components/tabs";
import { Page } from "@/components/ui/panel";

export const metadata = { title: "Settings" };

export default async function SettingsLayout({ children, params }: LayoutProps<"/b/[workspaceId]/settings">) {
  const base = `/b/${(await params).workspaceId}/settings`;
  return (
    <Page title="Settings">
      <Tabs
        label="Settings"
        tabs={[
          { label: "Business", href: `${base}/business` },
          { label: "Delivery", href: `${base}/delivery` },
          { label: "People", href: `${base}/people` },
          { label: "Money rules", href: `${base}/money` },
        ]}
      />
      {children}
    </Page>
  );
}
