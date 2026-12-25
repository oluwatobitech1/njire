import Link from "next/link";
import { readQuery, Search } from "@/components/search";
import { buttonClass, linkClass, quietButtonClass } from "@/components/styles";
import { Icon } from "@/components/ui/icons";
import { Empty, Page, Panel } from "@/components/ui/panel";
import { Status } from "@/components/ui/status";
import { Table } from "@/components/ui/table";
import { formatKobo } from "@/lib/format";
import { inWorkspace } from "@/lib/session";
import { listProducts } from "@/services/catalogue";

type Product = Awaited<ReturnType<typeof listProducts>>[number];

const sizeList = (sizes: Product["sizes"]) =>
  sizes
    .filter((size) => size.name !== "Default")
    .map((size) => (size.stock === 0 ? `${size.name} (sold out)` : size.name))
    .join(", ") || "One size";

function StockStatus({ product }: { product: Product }) {
  if (!product.active) return <Status tone="quiet">Hidden</Status>;
  const counted = product.sizes.filter((size) => size.stock !== null);
  if (counted.length < product.sizes.length) return <Status tone="good">Available</Status>;
  const total = counted.reduce((sum, size) => sum + size.stock!, 0);
  if (total === 0) return <Status tone="bad">Sold out</Status>;
  const low = total <= 5 || counted.some((size) => size.stock === 0);
  return <Status tone={low ? "wait" : "good"}>{`${total} in stock`}</Status>;
}

export const metadata = { title: "Products" };

export default async function Products({ params, searchParams }: PageProps<"/b/[workspaceId]/products">) {
  const { workspaceId } = await params;
  const search = readQuery((await searchParams).q);
  const { products, owner } = await inWorkspace(workspaceId, async (tx, { role }) => ({
    products: await listProducts(tx),
    owner: role === "owner",
  }));
  const base = `/b/${workspaceId}/products`;
  const term = search.toLowerCase();
  const shown = products.filter((p) => p.name.toLowerCase().includes(term) || p.category?.toLowerCase().includes(term));
  const actions = owner && (
    <>
      <Link href={`${base}/import`} className={quietButtonClass}>
        <Icon name="upload" size={18} />
        Upload CSV
      </Link>
      <Link href={`${base}/new`} className={buttonClass}>
        <Icon name="plus" size={18} />
        Add product
      </Link>
    </>
  );
  return (
    <Page title="Products" intro="Your agent quotes only what is listed here." action={products.length > 0 && actions}>
      <Panel flush>
        {products.length === 0 ? (
          <Empty title="No products yet" action={actions}>
            Add them one at a time, or upload a spreadsheet saved as CSV.
          </Empty>
        ) : (
          <>
            <Search label="Search products" value={search} clear={base} />
            {shown.length === 0 ? (
              <Empty title={`No product matches “${search}”`}>Check the spelling, or search by category.</Empty>
            ) : (
              <Table
                label="Products"
                columns={[
                  { label: "Product" },
                  { label: "Sizes", wide: true },
                  { label: "Stock" },
                  { label: "Price", align: "right" },
                  ...(owner ? [{ label: "Lowest price", align: "right" as const, wide: true }] : []),
                ]}
                rows={shown.map((product) => ({
                  key: product.id,
                  cells: [
                    <div key="name">
                      {owner ? (
                        <Link href={`${base}/${product.id}`} className={linkClass}>
                          {product.name}
                        </Link>
                      ) : (
                        product.name
                      )}
                      {product.category && <p className="text-sm text-muted">{product.category}</p>}
                    </div>,
                    <span key="sizes" className="text-muted">
                      {sizeList(product.sizes)}
                    </span>,
                    <StockStatus key="stock" product={product} />,
                    formatKobo(product.priceKobo),
                    ...(owner ? [<span key="lowest" className="text-muted">{formatKobo(product.minPriceKobo)}</span>] : []),
                  ],
                }))}
              />
            )}
          </>
        )}
      </Panel>
    </Page>
  );
}
