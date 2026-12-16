"use client";

import Link from "next/link";
import type { FabricMovementType, FabricRollStatus, FabricUnit } from "@/generated/prisma/enums";
import { DataTable } from "@/components/data-table";
import { units } from "@/lib/production-input";

const statuses = { IN_STOCK: "На складе", PARTIAL: "Частично", RETURNED: "Возвращён", DEPLETED: "Израсходован" };
const actions = {
  RECEIPT: "Приёмка", CUT: "Раскрой", RETURN_REST: "Возврат с раскроя", RETURN_CLIENT: "Возврат давальцу",
  WASTE_NORM: "Отходы по норме", WASTE_OVER: "Сверхнормативные отходы", DEFECT: "Брак",
};

type Row = {
  id: string; material: string; color: string; lot: string | null; client: string; doc: string;
  remaining: string; delta: string; unit: FabricUnit; status: FabricRollStatus;
};

export function RollList({ rows }: { rows: Row[] }) {
  return <DataTable data={rows} empty="Рулоны не найдены." columns={[
    ["Рулон", row => <Link className="text-link" href={"/dashboard/warehouse/" + row.id}>{row.material}<small>№ {row.id.slice(0, 8)}</small></Link>],
    ["Заказчик", row => <>{row.client}<small>М-15 № {row.doc}</small></>],
    ["Цвет и партия", row => <>{row.color}<small>{row.lot || "—"}</small></>],
    ["Отклонение", row => row.delta + " " + units[row.unit]],
    ["Остаток", row => <b className="whitespace-nowrap">{row.remaining} {units[row.unit]}</b>],
    ["Статус", row => statuses[row.status]],
    ["", row => <Link className="text-link" href={"/dashboard/warehouse/" + row.id}>Движения</Link>],
  ]} />;
}

type Movement = {
  date: string; type: FabricMovementType; quantity: string; user: string; order?: string; notes: string | null; defectId?: string;
};

export function History({ rows }: { rows: Movement[] }) {
  return <DataTable data={rows} columns={[
    ["Дата, МСК", row => row.date], ["Движение", row => actions[row.type]],
    ["Количество", row => (["RECEIPT", "RETURN_REST"].includes(row.type) ? "+" : "−") + row.quantity],
    ["Заказ", row => row.order ?? "—"], ["Сотрудник", row => row.user],
    ["Примечание", row => row.defectId ? <div>{row.notes}
      <a className="text-link" target="_blank" rel="noopener" href={"/api/orders/defect?id=" + row.defectId}>Фото брака</a>
    </div> : row.notes || "—"],
  ]} />;
}
