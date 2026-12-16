"use client";

import { DataTable } from "@/components/data-table";
import { totalUnits, type Grid, type Matrix } from "@/lib/order-input";

function values(rows: Matrix) {
  const lookup = new Map<string, number>();
  for (const row of rows) {
    const key = JSON.stringify([row.color, row.size]);
    lookup.set(key, (lookup.get(key) ?? 0) + row.qty);
  }
  return lookup;
}

export function MatrixTable({ grid, rows, change, plan }: {
  grid: Grid; rows: Matrix; change?: (rows: Matrix) => void; plan?: Matrix;
}) {
  const actual = values(rows);
  const target = values(plan ?? []);
  return <>
    <DataTable data={grid.colors} columns={[
      ["Цвет", color => <b>{color}</b>],
      ...grid.sizes.map((size): [string, (color: string) => React.ReactNode] => [size, color => {
        const key = JSON.stringify([color, size]);
        const value = actual.get(key);
        return <div>
          {change ? <input type="number" min="0" max="1000000" step="1" inputMode="numeric"
            aria-label={color + " · " + size} placeholder="0" value={value ?? ""}
            onChange={event => {
              const qty = event.target.valueAsNumber;
              const next = rows.filter(row => row.size !== size || row.color !== color);
              if (Number.isFinite(qty) && qty !== 0) next.push({ color, size, qty });
              change(next);
            }} /> : <b>{value ?? 0}</b>}
          {plan && <small>План {target.get(key) ?? 0}</small>}
        </div>;
      }]),
    ]} />
    <div className="bar border-t pt-4"><b>Итого {totalUnits(rows)} шт.</b>
      {plan && <span>План {totalUnits(plan)} шт.</span>}</div>
  </>;
}
