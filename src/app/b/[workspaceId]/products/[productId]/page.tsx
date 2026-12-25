import { notFound } from "next/navigation";
import { z } from "zod";
import { OwnerOnly, Page } from "@/components/page";
import { ProductForm } from "@/components/product-form";
import { koboToInput } from "@/lib/format";
import { inWorkspace } from "@/lib/session";
import { listProducts } from "@/services/catalogue";
import { saveProduct } from "../actions";

export default async function EditProduct({ params }: PageProps<"/b/[workspaceId]/products/[productId]">) {
  const { workspaceId, productId } = await params;
  if (!z.uuid().safeParse(productId).success) notFound();
  const { product, owner } = await inWorkspace(workspaceId, async (tx, { role }) => ({
    product: (await listProducts(tx, productId))[0],
    owner: role === "owner",
  }));
  if (!product) notFound();
  return (
    <Page title={product.name}>
      {owner ? (
        <ProductForm
          action={saveProduct.bind(null, workspaceId, productId)}
          product={{
            name: product.name,
            category: product.category ?? "",
            description: product.description,
            price: koboToInput(product.priceKobo),
            lowestPrice: koboToInput(product.minPriceKobo),
            active: product.active,
            sizes: product.sizes.map(({ name, stock }) => ({ name: name === "Default" ? "" : name, stock: stock?.toString() ?? "" })),
          }}
        />
      ) : (
        <OwnerOnly />
      )}
    </Page>
  );
}
