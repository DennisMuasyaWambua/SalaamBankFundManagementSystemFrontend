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
  selectedKey,
  onRowClick,
  footer,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  empty?: ReactNode;
  /** The row to show as selected, by key; pair with onRowClick. */
  selectedKey?: string | null;
  /** Makes rows clickable. Clicks on controls inside a row are left alone. */
  onRowClick?: (row: T) => void;
  /**
   * Total rows, written as `<tr>`s of the same columns. In the table rather
   * than under it so a total sits beneath the column it totals.
   */
  footer?: ReactNode;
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
            rows.map((row, index) => {
              const key = rowKey(row, index);
              return (
                // The id lets a link such as /clients#row-<id> scroll to and
                // highlight this row; the global search relies on it.
                <tr
                  key={key}
                  id={rowAnchor(key)}
                  data-selected={selectedKey === key ? "true" : undefined}
                  className={onRowClick ? "cursor-pointer" : ""}
                  onClick={
                    onRowClick
                      ? (event) => {
                          const target = event.target as HTMLElement;
                          if (target.closest("button, a, input, select, textarea")) return;
                          onRowClick(row);
                        }
                      : undefined
                  }
                >
                  {columns.map((column) => (
                    <td
                      key={column.header}
                      className={column.align === "right" ? "text-right" : ""}
                    >
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
        {footer ? <tfoot>{footer}</tfoot> : null}
      </table>
    </div>
  );
}

/** The element id a row is given, and the hash a link uses to reach it. */
export function rowAnchor(key: string): string {
  return `row-${key}`;
}
