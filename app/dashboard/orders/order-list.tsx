"use client";

import Link from "next/link";
import { DataTable } from "@/components/data-table";

type Row = { id: string; number: string; client: string; deadline: string; plan: number; cut: number; price?: string; status: string };
export function OrderList({ rows }: { rows: Row[] }) {
  return <DataTable data={rows} empty="Заказов пока нет." columns={[
    ["Заказ", row => <Link className="text-link" href={"/dashboard/orders/" + row.id}>№ {row.number}</Link>],
    ["Заказчик", row => row.client], ["Срок", row => row.deadline], ["План, шт.", row => row.plan],
    ["Выкроено", row => row.cut], ["Статус", row => row.status],
    ...(rows[0]?.price ? [["Цена, ₽", (row: Row) => row.price] as [string, (row: Row) => string | undefined]] : []),
  ]} />;
}
