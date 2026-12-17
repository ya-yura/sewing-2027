"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { DataTable } from "@/components/data-table";
import { message, send } from "@/components/form";
import type { Issue } from "@/lib/kiz/parser";
import type { Pool } from "@/lib/kiz/pool";

type Report = { inserted: number; duplicatesInPool: number; errors: Issue[]; duplicatesInFile: Issue[] };

function Issues({ title, rows }: { title: string; rows: Issue[] }) {
  const [limit, setLimit] = useState(30);
  if (!rows.length) return null;
  return <details className="editor">
    <summary>{title} · {rows.length}</summary>
    {rows.slice(0, limit).map((row, i) => <p key={i}>Строка {row.line} — {row.message}</p>)}
    {rows.length > limit && <button className="text-link" onClick={() => setLimit(limit + 30)}>Показать ещё</button>}
  </details>;
}

export function PoolEditor({ orderId, data }: { orderId: string; data: Pool }) {
  const router = useRouter();
  const [pending, setPending] = useState<"import" | "map" | null>(null);
  const busy = pending !== null;
  const [error, setError] = useState("");
  const [report, setReport] = useState<Report>();
  const [editing, edit] = useState("");
  const [mapError, setMapError] = useState("");
  const { rows, variants, matrix } = data;

  return <>
    <section className="sheet stack">
      <form className="bar items-end" onSubmit={async event => {
        event.preventDefault();
        if (busy) return;
        const form = event.currentTarget;
        setPending("import");
        setError("");
        setReport(undefined);
        try {
          const body = new FormData(form);
          body.set("orderId", orderId);
          const response = await send("/api/kiz/import", body);
          setReport(await response.json());
          form.reset();
          router.refresh();
        } catch (reason) { setError(message(reason)); }
        finally { setPending(null); }
      }}>
        <label className="grow">Файл из личного кабинета
          <input type="file" name="file" accept=".csv,.tsv,.txt,.pdf" required />
        </label>
        <button disabled={busy} className="action"><Upload size={19} />{pending === "import" ? "Обработка…" : "Загрузить КИЗ"}</button>
      </form>
      <small>CSV, TSV, TXT или PDF до 10 МБ. Для PDF нужен текстовый слой. Надёжнее использовать исходный CSV с разделителями GS.</small>
      {error && <p role="alert" className="problem">{error}</p>}
      {report && <div className="stack rounded-xl bg-secondary p-4">
        <p role="status"><b>Добавлено — {report.inserted}</b> · Уже в цехе — {report.duplicatesInPool} ·
          Повторов в файле — {report.duplicatesInFile.length} · Ошибок — {report.errors.length}</p>
        <Issues title="Ошибки" rows={report.errors} />
        <Issues title="Повторы в файле" rows={report.duplicatesInFile} />
      </div>}
    </section>
    <section className="sheet stack">
      <h2>Пул по размерам</h2>
      <DataTable data={variants} empty="Загрузите коды, чтобы увидеть остатки." columns={[
        ["Цвет", row => row.color ?? "Без привязки"], ["Размер", row => row.size ?? "—"],
        ["Загружено", row => row.loaded], ["Свободно", row => row.FREE], ["Напечатано", row => row.PRINTED],
        ["Верифицировано", row => row.VERIFIED], ["Брак", row => row.DAMAGED],
      ]} />
    </section>
    <section className="sheet stack">
      <h2>Привязка GTIN к заказу</h2>
      <small>Выберите сочетание цвета и размера из плана заказа и укажите штрихкод WB или Ozon. После сохранения привязка фиксируется.</small>
      <DataTable data={rows} empty="Нет загруженных GTIN." columns={[
        ["GTIN", row => <b className="tabular-nums">{row.gtin14}</b>],
        ["Кодов", row => row.loaded],
        ["Цвет и размер", row => row.color ? row.color + " · " + row.size : "Не выбраны"],
        ["Штрихкод", row => row.mpBarcode ?? "—"],
        ["", row => !row.color && <button type="button" className="text-link" disabled={busy}
          onClick={() => { edit(row.gtin14); setMapError(""); }}>Привязать</button>],
      ]} />
      {editing && <form key={editing} className="stack border-t pt-4" onSubmit={async event => {
        event.preventDefault();
        const body = new FormData(event.currentTarget);
        const variant = matrix[Number(body.get("variant"))];
        if (!variant || busy) return;
        setPending("map");
        setMapError("");
        try {
          await send("/api/kiz/map", { orderId, gtin14: editing, color: variant.color, size: variant.size, mpBarcode: body.get("mpBarcode") });
          edit("");
          router.refresh();
        } catch (reason) { setMapError(message(reason)); }
        finally { setPending(null); }
      }}>
        <b>GTIN {editing}</b>
        <div className="fields">
          <label>Цвет и размер<select autoFocus required name="variant" defaultValue="">
            <option value="">Выберите из плана</option>
            {matrix.map((row, i) => <option key={i} value={i}>{row.color} · {row.size} · {row.qty} шт.</option>)}
          </select></label>
          <label>Штрихкод WB / Ozon<input name="mpBarcode" required maxLength={80} placeholder="Code 128 или EAN-13" /></label>
        </div>
        {mapError && <p role="alert" className="problem">{mapError}</p>}
        <div className="tools"><button className="action" disabled={busy}>{pending === "map" ? "Сохранение…" : "Сохранить привязку"}</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => edit("")}>Отмена</button></div>
      </form>}
    </section>
  </>;
}
