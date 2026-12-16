"use client";

import { useState } from "react";
import type { BundleStatus } from "@/generated/prisma/enums";
import { DataTable } from "@/components/data-table";
import { Form } from "@/components/form";
import { bundleStatuses } from "@/lib/order-input";

type Row = {
  id: string; code: string; color: string; size: string; status: BundleStatus;
  current: number; initial: number; parent?: string; done: number; defects: number;
};

export function PrintLinks({ orderId, id, batchId }: { orderId: string; id?: string; batchId?: string }) {
  const url = "/api/orders/routes?orderId=" + orderId + (id ? "&bundleId=" + id : "")
    + (batchId ? "&cutBatchId=" + batchId : "") + "&format=";
  return <div className="tools text-sm">
    <a className="text-link" href={url + "a4"} target="_blank" rel="noopener">{id ? "А4" : "Лист А4 · 4 карточки"}</a>
    <a className="text-link" href={url + "thermal"} target="_blank" rel="noopener">{id ? "75×120" : "Термопринтер · 75×120 мм"}</a>
  </div>;
}

function Split({ orderId, row }: { orderId: string; row: Row }) {
  const [defect, setDefect] = useState(true);
  return <Form url="/api/orders/split" submit={defect ? "Списать брак" : "Разделить пачку"}>
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="bundleId" value={row.id} />
      <label>Действие<select name="kind" onChange={event => setDefect(event.target.value === "DEFECT")}>
        <option value="DEFECT">Списать брак</option>
        {row.current > 1 && <option value="SPLIT">Разделить на две</option>}
      </select></label>
      <label>{defect ? "Брак, шт." : "Первая пачка, шт."}<input type="number" name="qty" min={1}
        max={row.current - (defect ? 0 : 1)} required /></label>
      <small>Исходный QR закроется. Для оставшихся изделий распечатайте новые листы.</small>
    </Form>;
}

export function Bundles({ orderId, rows, canSplit }: { orderId: string; rows: Row[]; canSplit: boolean }) {
  const [selected, select] = useState("");
  const [page, setPage] = useState(0);
  const limit = 50;
  return <>
    <DataTable data={rows.slice(page * limit, (page + 1) * limit)} empty="Пачки появятся после проведения акта раскроя." columns={[
    ["Пачка", row => <div><b>{row.code}</b>{row.parent && <small>Из {row.parent}</small>}</div>],
    ["Цвет и размер", row => row.color + " · " + row.size],
    ["Изделий", row => <div>{row.current} из {row.initial}{!!row.defects && <small>Брак {row.defects}</small>}</div>],
    ["Статус", row => <div>{bundleStatuses[row.status]}<small>Операций закрыто {row.done}</small></div>],
    ["Печать", row => row.current > 0 && <PrintLinks orderId={orderId} id={row.id} />],
    ["", row => canSplit && row.current > 0 && (row.status === "CREATED" || row.status === "IN_PROGRESS") &&
      <div className="stack">
        <button type="button" className="text-link" aria-expanded={selected === row.id}
          onClick={() => select(selected === row.id ? "" : row.id)}>Списать брак / Разделить пачку</button>
        {selected === row.id && <Split orderId={orderId} row={row} />}
      </div>],
    ]} />
    {rows.length > limit && <div className="bar">
      <button className="secondary" disabled={!page} onClick={() => setPage(page - 1)}>Назад</button>
      <small>Страница {page + 1} из {Math.ceil(rows.length / limit)}</small>
      <button className="secondary" disabled={(page + 1) * limit >= rows.length} onClick={() => setPage(page + 1)}>Далее</button>
    </div>}
  </>;
}
