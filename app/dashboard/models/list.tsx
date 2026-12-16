"use client";

import Link from "next/link";
import { DataTable, type Choice } from "@/components/data-table";

type Model = Choice & { sku: string; client: string; sizes: string; colors: string; count: number };
export function ModelList({ rows }: { rows: Model[] }) {
  return <DataTable data={rows} columns={[
    ["Модель", row => <Link className="text-link" href={"/dashboard/models/" + row.id}>{row.name}</Link>],
    ["Артикул", row => row.sku], ["Заказчик", row => row.client], ["Размеры", row => row.sizes],
    ["Цвета", row => row.colors], ["Операций", row => row.count],
  ]} />;
}
