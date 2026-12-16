"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { z } from "zod";
import { ClientSelect, DataTable, updateRow, type Choice } from "@/components/data-table";
import { message, send } from "@/components/form";
import { discrepancy, receiptInput, type rollInput, units } from "@/lib/production-input";

type Roll = z.input<typeof rollInput>;
const blank: Roll = { materialName: "", color: "", lotNumber: "", unit: "M", qtyDoc: "", qtyFact: "", widthCm: "" };

export function ReceiptForm({ clients }: { clients: Choice[] }) {
  const router = useRouter();
  const [rows, setRows] = useState([blank]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function update(i: number, patch: Partial<Roll>) {
    setRows(updateRow(rows, i, patch));
  }
  function field(row: Roll, i: number, key: Exclude<keyof Roll, "unit">, label: string, numeric = false) {
    return <input aria-label={label} placeholder={label} required={key !== "lotNumber"}
      inputMode={numeric ? "decimal" : "text"} className={key === "materialName" ? "wide" : ""}
      value={row[key]} onChange={event => update(i, { [key]: event.target.value })} />;
  }
  return <form className="stack" onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    const input = { ...Object.fromEntries(new FormData(event.currentTarget)), rolls: rows };
    const result = receiptInput.safeParse(input);
    if (!result.success) {
      const index = result.error.issues[0]?.path[1];
      setError(typeof index === "number"
        ? "Проверьте рулон № " + (index + 1) + ". Количество больше нуля, до трёх знаков после запятой. Ширина до сотых."
        : "Проверьте реквизиты накладной.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await send("/api/warehouse/receipts", input);
      const receipt: { id: string } = await response.json();
      router.replace("/dashboard/warehouse?receipt=" + receipt.id);
    } catch (reason) { setError(message(reason)); setBusy(false); }
  }}>
    <div className="fields">
      <ClientSelect clients={clients} />
      <label>Договор подряда<input name="contractRef" required maxLength={200} /></label>
      <label>Номер М-15<input name="docNumber" required maxLength={80} /></label>
      <label>Дата М-15<input name="docDate" required type="date" /></label>
    </div>
    <DataTable data={rows} columns={[
      ["№", (_, i) => i + 1],
      ["Материал и цвет", (r, i) => <div className="grid gap-1">{field(r, i, "materialName", "Материал")}{field(r, i, "color", "Цвет")}</div>],
      ["Партия", (r, i) => field(r, i, "lotNumber", "Партия красителя")],
      ["Ед.", (r, i) => <select aria-label="Единица" value={r.unit} onChange={e => update(i, { unit: e.target.value === "M" ? "M" : "KG" })}>
        <option value="M">м</option><option value="KG">кг</option></select>],
      ["По М-15", (r, i) => field(r, i, "qtyDoc", "По М-15", true)],
      ["По промеру", (r, i) => field(r, i, "qtyFact", "Факт", true)],
      ["Отклонение", r => <output className="whitespace-nowrap">{discrepancy(r.qtyDoc, r.qtyFact)} {units[r.unit]}</output>],
      ["Ширина, см", (r, i) => field(r, i, "widthCm", "Ширина", true)],
      ["", (_, i) => <button type="button" className="compact text-destructive" aria-label="Удалить рулон" disabled={rows.length === 1}
        onClick={() => setRows(rows.filter((_, n) => n !== i))}>×</button>],
    ]} />
    <div className="bar">
      <button type="button" className="secondary" disabled={rows.length >= 100} onClick={() => setRows([...rows, blank])}>Добавить рулон</button>
      <button className="action" disabled={busy}>{busy ? "Сохраняем…" : "Провести приёмку"}</button>
    </div>
    {error && <p className="problem" role="alert">{error}</p>}
  </form>;
}
