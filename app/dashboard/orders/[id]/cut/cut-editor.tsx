"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { message, send } from "@/components/form";
import { updateRow } from "@/components/data-table";
import { units } from "@/lib/production-input";
import {
  bundleCount, cutInput, cutRoll, movementKeys, movementNames, netFabric,
  type CutRoll, type Grid, type Matrix,
} from "@/lib/order-input";
import { MatrixTable } from "../../matrix";

type Roll = {
  id: string; materialName: string; color: string; lotNumber: string | null; unit: "M" | "KG"; qtyRemaining: string;
};

function fillZeros(row: CutRoll) {
  const result = { ...row };
  for (const key of movementKeys) result[key] ||= "0";
  return result;
}

function rollName(row: Roll) {
  return [row.materialName, row.color, row.lotNumber, "№ " + row.id.slice(0, 8),
    row.qtyRemaining + " " + units[row.unit]].filter(Boolean).join(" · ");
}

export function CutEditor({ orderId, grid, plan, previousUnits, rolls, date }: {
  orderId: string; grid: Grid; plan: Matrix; previousUnits: number; rolls: Roll[]; date: string;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Matrix>([]);
  const [used, setUsed] = useState<CutRoll[]>([]);
  const [size, setSize] = useState("20");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [id] = useState(() => crypto.randomUUID());
  const selected = new Set(used.map(row => row.fabricRollId));
  const stock = new Map(rolls.map(row => [row.id, row]));
  const bundleSize = Number(size);
  const count = bundleSize > 0 ? bundleCount(rows, bundleSize) : 0;
  return <form className="stack" onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const parsed = cutInput.safeParse({
      id, orderId, cutDate: fields.get("cutDate"), matrix: rows, bundleSize, rolls: used.map(fillZeros),
    });
    if (!parsed.success) {
      setError("Укажите фактические количества, кратность и расход ткани до тысячных. Выберите от 1 до 100 рулонов.");
      return;
    }
    const body = new FormData();
    body.set("cut", JSON.stringify(parsed.data));
    for (const { fabricRollId } of used) {
      const file = fields.get(fabricRollId);
      if (file instanceof File && file.size) body.set(fabricRollId, file);
    }
    setError("");
    setBusy(true);
    try {
      await send("/api/orders/cut", body);
      router.replace("/dashboard/orders/" + orderId);
      router.refresh();
    } catch (reason) { setError(message(reason)); setBusy(false); }
  }}>
    <section className="sheet stack">
      <div className="bar"><h2>Выкроено по этому акту</h2>
        <label>Дата раскроя<input type="date" name="cutDate" required defaultValue={date} /></label></div>
      <MatrixTable grid={grid} plan={plan} rows={rows} change={setRows} />
      <div className="bar">
        <label>Изделий в пачке<input type="number" min={1} max={1000000} required value={size}
          onChange={event => setSize(event.target.value)} list="multiples" /></label>
        <datalist id="multiples">{[10, 15, 20, 25].map(value => <option key={value} value={value} />)}</datalist>
        <div><small>Выкроено ранее {previousUnits} шт.</small><b>Будет создано пачек — {count}</b></div>
      </div>
    </section>
    <section className="sheet stack">
      <h2>Ткань заказчика</h2>
      <p>К списанию идёт настил за вычетом мерного лоскута, плюс отходы и брак. Введите отходы и брак отдельно от настила.</p>
      {used.map((row, i) => {
        const roll = stock.get(row.fabricRollId)!;
        const data = cutRoll.safeParse(fillZeros(row)).data;
        const net = data && netFabric(data);
        const after = net && new Decimal(roll.qtyRemaining).minus(net);
        return <fieldset key={roll.id} className="stack border-t pt-4">
          <div className="bar"><b>{rollName(roll)}</b>
            <button type="button" className="danger" onClick={() => setUsed(used.filter(r => r !== row))}>Убрать</button></div>
          <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {movementKeys.map(key => <label key={key}>{movementNames[key]}, {units[roll.unit]}
              <input inputMode="decimal" placeholder="0,000" value={row[key]} onChange={event =>
                setUsed(updateRow(used, i, { [key]: event.target.value }))} /></label>)}
          </div>
          {row.DEFECT && <label>Фото брака ткани
            <input type="file" name={roll.id} accept="image/jpeg,image/png,image/webp" />
            <small>До 5 МБ на фото, до 30 МБ на акт</small></label>}
          {net && after ? <div className={after.lt("0") || net.lt("0") ? "problem" : "bar"}>
            К списанию {net.toFixed(3)} {units[roll.unit]} · Останется {after.toFixed(3)} {units[roll.unit]}
          </div> : <p className="problem">Проверьте значения до тысячных.</p>}
        </fieldset>;
      })}
      <label>Добавить рулон<select value="" onChange={event => {
        if (event.target.value) setUsed([...used, {
          fabricRollId: event.target.value, CUT: "", RETURN_REST: "", WASTE_NORM: "", WASTE_OVER: "", DEFECT: "",
        }]);
      }}>
        <option value="">Выберите рулон со склада</option>
        {rolls.filter(row => !selected.has(row.id)).map(row => <option key={row.id} value={row.id}>{rollName(row)}</option>)}
      </select></label>
    </section>
    {error && <p role="alert" className="problem">{error}</p>}
    <button className="action" disabled={busy || !used.length || !rows.length}>{busy ? "Проводим…" : "Провести акт и создать пачки"}</button>
  </form>;
}
