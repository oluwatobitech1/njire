import { ImportForm } from "@/components/import-form";
import { OwnerOnly, Page, Panel } from "@/components/ui/panel";
import { inWorkspace } from "@/lib/session";
import { uploadProducts } from "../actions";

const example = [
  ["name", "size", "price", "lowest_price", "stock"],
  ["Green gown", "M", "40,000", "35,000", "3"],
  ["Green gown", "L", "40,000", "35,000", "2"],
  ["Beaded bag", "", "15,000", "13,500", ""],
];

export const metadata = { title: "Upload products" };

export default async function Import({ params }: PageProps<"/b/[workspaceId]/products/import">) {
  const { workspaceId } = await params;
  const owner = await inWorkspace(workspaceId, async (_tx, { role }) => role === "owner");
  return (
    <Page back={{ href: `/b/${workspaceId}/products`, label: "Products" }} title="Upload products" intro="Use one row for each size. A product with the same name as one you already have is updated.">
      <Panel className="max-w-2xl">
      <div className="mb-6 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line">
              {example[0].map((cell) => (
                <th key={cell} scope="col" className="py-2 pr-4 font-medium">
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {example.slice(1).map((row, index) => (
              <tr key={index} className="border-b border-line text-muted">
                {row.map((cell, column) => (
                  <td key={column} className="py-2 pr-4 whitespace-nowrap">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-sm text-muted">You can also add columns named category and description.</p>
      </div>
      {owner ? <ImportForm action={uploadProducts.bind(null, workspaceId)} /> : <OwnerOnly />}
      </Panel>
    </Page>
  );
}
