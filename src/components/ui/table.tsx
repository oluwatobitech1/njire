import type { ReactNode } from "react";

export type Column = { label: string; align?: "right"; /** Hidden on phones, where space is short. */ wide?: boolean };

const place = (column: Column) => `${column.align === "right" ? "text-right" : ""} ${column.wide ? "hidden md:table-cell" : ""}`;

/** Every list of records in Njire uses this table. Each row holds one cell per column. */
export function Table({ label, columns, rows }: { label: string; columns: Column[]; rows: { key: string; cells: ReactNode[] }[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[0.9375rem]">
        <caption className="sr-only">{label}</caption>
        <thead className="border-y border-line bg-canvas text-sm text-muted">
          <tr>
            {columns.map((column) => (
              <th key={column.label} scope="col" className={`px-3 py-2 font-medium first:pl-5 last:pr-5 ${place(column)}`}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr key={row.key} className="align-top hover:bg-canvas/60">
              {row.cells.map((cell, index) => (
                <td key={columns[index].label} className={`px-3 py-3 first:pl-5 last:pr-5 ${place(columns[index])} ${columns[index].align ? "tabular-nums" : ""}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
