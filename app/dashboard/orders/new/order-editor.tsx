"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Choice } from "@/components/data-table";
import { message, send } from "@/components/form";
import { orderInput, type Grid, type Matrix } from "@/lib/order-input";
import { MatrixTable } from "../matrix";

type Model = Choice & Grid & { clientId: string; operations: number };
export function OrderEditor({ clients, models }: { clients: Choice[]; models: Model[] }) {
  const router = useRouter();
  const [clientId, setClient] = useState("");
  const [modelId, setModel] = useState("");
  const [rows, setRows] = useState<Matrix>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const model = models.find(row => row.id === modelId);
  return <form className="stack" onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    const result = orderInput.safeParse({ ...Object.fromEntries(new FormData(event.currentTarget)), clientId, modelId, matrix: rows });
    if (!result.success) {
      setError("Проверьте номер, цену до копеек и целые количества. Укажите хотя бы одно изделие.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await send("/api/orders", result.data);
      const order: { id: string } = await response.json();
      router.replace("/dashboard/orders/" + order.id);
    } catch (reason) { setError(message(reason)); setBusy(false); }
  }}>
    <div className="sheet stack">
      <div className="fields">
        <label>Заказчик<select required value={clientId} onChange={e => { setClient(e.target.value); setModel(""); setRows([]); }}>
          <option value="">Выберите заказчика</option>{clients.map(row => <option value={row.id} key={row.id}>{row.name}</option>)}
        </select></label>
        <label>Модель<select required value={modelId} disabled={!clientId} onChange={e => { setModel(e.target.value); setRows([]); }}>
          <option value="">Выберите модель</option>{models.filter(row => row.clientId === clientId).map(row =>
            <option value={row.id} key={row.id}>{row.name}</option>)}</select></label>
        <label>Номер заказа<input required name="orderNumber" maxLength={80} /></label>
        <label>Срок выполнения<input type="date" name="deadline" required /></label>
        <label>Договорная цена пошива, ₽ за шт.<input name="contractPriceUnit" required inputMode="decimal" placeholder="0,00" /></label>
      </div>
    </div>
    {model && <section className="sheet stack">
      <h2>План по цветам и размерам</h2>
      <MatrixTable grid={model} rows={rows} change={setRows} />
      <small>Заказ сохранит текущую техкарту и нормы расхода. Операций в техкарте — {model.operations}.</small>
      {!model.operations && <p className="problem">В техкарте пока нет операций. Если они нужны, добавьте их до создания заказа.</p>}
    </section>}
    {error && <p role="alert" className="problem">{error}</p>}
    <button className="action" disabled={busy || !model}>{busy ? "Сохраняем…" : "Создать заказ"}</button>
  </form>;
}
