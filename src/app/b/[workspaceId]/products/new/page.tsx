import { OwnerOnly, Page, Panel } from "@/components/ui/panel";
import { ProductForm } from "@/components/product-form";
import { inWorkspace } from "@/lib/session";
import { saveProduct } from "../actions";

export const metadata = { title: "Add a product" };

export default async function NewProduct({ params }: PageProps<"/b/[workspaceId]/products/new">) {
  const { workspaceId } = await params;
  const owner = await inWorkspace(workspaceId, async (_tx, { role }) => role === "owner");
  return (
    <Page back={{ href: `/b/${workspaceId}/products`, label: "Products" }} title="Add a product">
      <Panel className="max-w-2xl">{owner ? <ProductForm action={saveProduct.bind(null, workspaceId, null)} /> : <OwnerOnly />}</Panel>
    </Page>
  );
}
