"use client";

import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type { ReactNode } from "react";

type Column<T> = [title: string, render: (row: T, index: number) => ReactNode];

export function updateRow<T>(rows: T[], index: number, patch: Partial<T>) {
  return rows.map((row, i) => i === index ? { ...row, ...patch } : row);
}

export function DataTable<T>({ data, columns, empty = "Записей пока нет." }: {
  data: T[]; columns: Column<T>[]; empty?: string;
}) {
  // TanStack хранит состояние в экземпляре таблицы. Ячейки редактора должны сохранять фокус при вводе.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data, columns: columns.map(([header], index) => ({ id: String(index), header })),
    getCoreRowModel: getCoreRowModel(),
  });
  if (!data.length) return <p className="text-muted-foreground">{empty}</p>;
  return <div className="grid-wrap">
    <table>
      <thead>{table.getHeaderGroups().map(group => <tr key={group.id}>
        {group.headers.map(header => <th scope="col" key={header.id}>{columns[header.index]?.[0]}</th>)}
      </tr>)}</thead>
      <tbody>{table.getRowModel().rows.map(row => <tr key={row.id}>
        {row.getVisibleCells().map(cell => {
          const column = columns[cell.column.getIndex()];
          return <td key={cell.id} data-title={column?.[0]}>{column?.[1](row.original, row.index)}</td>;
        })}
      </tr>)}</tbody>
    </table>
  </div>;
}

export type Choice = { id: string; name: string };
export function ClientSelect({ clients, initial, filter = false }: { clients: Choice[]; initial?: string; filter?: boolean }) {
  return <ChoiceSelect name="clientId" label="Заказчик" items={clients} initial={initial} required={!filter}
    placeholder={filter ? "Все заказчики" : "Выберите заказчика"} />;
}

export function ChoiceSelect({ name, label, items, initial, required, placeholder }: {
  name: string; label: string; items: Choice[]; initial?: string; required: boolean; placeholder: string;
}) {
  return <label>{label}<select name={name} required={required} defaultValue={initial ?? ""}>
    <option value="">{placeholder}</option>
    {items.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
  </select></label>;
}
