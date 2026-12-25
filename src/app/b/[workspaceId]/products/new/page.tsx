import { OwnerOnly, Page } from "@/components/page";
import { ProductForm } from "@/components/product-form";
import { inWorkspace } from "@/lib/session";
import { saveProduct } from "../actions";

export default async function NewProduct({ params }: PageProps<"/b/[workspaceId]/products/new">) {
  const { workspaceId } = await params;
  const owner = await inWorkspace(workspaceId, async (_tx, { role }) => role === "owner");
  return <Page title="Add a product">{owner ? <ProductForm action={saveProduct.bind(null, workspaceId, null)} /> : <OwnerOnly />}</Page>;
}
