import type { ReactNode } from "react";

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  align?: "left" | "right";
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  empty = "No records yet.",
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  empty?: ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.header} className={column.align === "right" ? "text-right" : ""}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="py-8 text-center text-muted">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row, index) => (
              // The id lets a link such as /clients#row-<id> scroll to and
              // highlight this row; the global search relies on it.
              <tr key={rowKey(row, index)} id={rowAnchor(rowKey(row, index))}>
                {columns.map((column) => (
                  <td
                    key={column.header}
                    className={column.align === "right" ? "text-right" : ""}
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

/** The element id a row is given, and the hash a link uses to reach it. */
export function rowAnchor(key: string): string {
  return `row-${key}`;
}
