import Link from "next/link";
import { Page } from "@/components/page";
import { buttonClass, quietButtonClass } from "@/components/styles";
import { formatKobo } from "@/lib/format";
import { inWorkspace } from "@/lib/session";
import { listProducts } from "@/services/catalogue";

type Sizes = Awaited<ReturnType<typeof listProducts>>[number]["sizes"];
const describe = (sizes: Sizes) =>
  sizes
    .map(({ name, stock }) => {
      const amount = stock === null ? "" : stock === 0 ? "sold out" : `${stock} left`;
      return name === "Default" ? amount || "Stock not counted" : amount ? `${name}: ${amount}` : name;
    })
    .join(", ");

export default async function Products({ params }: PageProps<"/b/[workspaceId]/products">) {
  const { workspaceId } = await params;
  const { products, owner } = await inWorkspace(workspaceId, async (tx, { role }) => ({
    products: await listProducts(tx),
    owner: role === "owner",
  }));
  const base = `/b/${workspaceId}/products`;
  const actions = owner && (
    <div className="flex flex-wrap gap-3">
      <Link href={`${base}/import`} className={quietButtonClass}>
        Upload CSV
      </Link>
      <Link href={`${base}/new`} className={buttonClass}>
        Add product
      </Link>
    </div>
  );
  return (
    <Page title="Products" intro="Your agent quotes only what is listed here." action={actions}>
      {products.length === 0 ? (
        <div className="border-y border-line py-12">
          <p className="font-medium">No products yet</p>
          <p className="mt-1 text-muted">Add them one at a time, or upload a spreadsheet saved as CSV.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {products.map((product) => (
            <li key={product.id} className="flex flex-wrap items-baseline gap-x-6 gap-y-1 py-4">
              <div className="min-w-0 flex-1 basis-60">
                {owner ? (
                  <Link href={`${base}/${product.id}`} className="font-medium underline-offset-2 hover:underline">
                    {product.name}
                  </Link>
                ) : (
                  <span className="font-medium">{product.name}</span>
                )}
                {!product.active && <span className="ml-2 text-sm text-muted">Hidden</span>}
                <p className="text-muted">{describe(product.sizes)}</p>
              </div>
              <div className="tabular-nums sm:text-right">
                <p>{formatKobo(product.priceKobo)}</p>
                {owner && <p className="text-sm text-muted">Lowest {formatKobo(product.minPriceKobo)}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
