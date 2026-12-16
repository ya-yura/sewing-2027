"use client";

import Image from "next/image";
import { useState } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { ClientSelect, DataTable, updateRow, type Choice } from "@/components/data-table";
import { Form, message, send } from "@/components/form";
import { modelInput, stages, units, type ModelData, type Norm, type Operation } from "@/lib/production-input";

const presets = { "XS–XXL": ["XS", "S", "M", "L", "XL", "XXL"], "42–54": ["42", "44", "46", "48", "50", "52", "54"] };

function Tags({ title, values, change, sizes }: {
  title: string; values: string[]; change: (tags: string[]) => void; sizes?: boolean;
}) {
  const [text, setText] = useState("");
  function add() {
    const tags = [...values];
    for (const part of text.split(/[,;]/)) {
      const tag = part.trim();
      if (tag && !tags.some(value => value.toLowerCase() === tag.toLowerCase())) tags.push(tag);
    }
    change(tags);
    setText("");
  }
  return <div className="flex flex-col gap-2">
    <div className="tools"><b className="text-sm">{title}</b>
      {sizes && Object.entries(presets).map(([label, set]) =>
        <button key={label} type="button" className="chip" onClick={() => change(set)}>{label}</button>)}
    </div>
    <div className="flex gap-2">
      <input aria-label={title} value={text} placeholder={sizes ? "Другой размер" : "Введите цвет"}
        onChange={event => setText(event.target.value)} onBlur={add}
        onKeyDown={event => {
          if (event.key === "Enter" || event.key === ",") { event.preventDefault(); add(); }
        }} />
      <button type="button" className="secondary" onMouseDown={event => event.preventDefault()} onClick={add}>Добавить</button>
    </div>
    <div className="tools">{values.map(value =>
      <button className="chip" type="button" key={value} aria-label={"Убрать " + value}
        onClick={() => change(values.filter(v => v !== value))}>{value}<X size={14} /></button>)}</div>
  </div>;
}

function removeButton(remove: () => void, title: string) {
  return <button type="button" className="compact text-destructive" aria-label={title} onClick={remove}><X size={18} /></button>;
}

function Operations({ rows, change, sources }: {
  rows: Operation[]; change: (rows: Operation[]) => void; sources: (Choice & { skuInternal: string })[];
}) {
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function update(i: number, patch: Partial<Operation>) {
    change(updateRow(rows, i, patch));
  }
  function move(i: number, to: number) {
    const result = [...rows];
    const [row] = result.splice(i, 1);
    if (row) result.splice(to, 0, row);
    change(result);
  }
  async function clone() {
    if (!source || (rows.length && !confirm("Заменить текущие операции копией техкарты?"))) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/models/operations?id=" + source);
      if (!response.ok) throw new Error("Не удалось загрузить техкарту.");
      change(await response.json());
    } catch (reason) { setError(message(reason)); }
    finally { setBusy(false); }
  }
  return <fieldset disabled={busy} className="stack">
    {sources.length > 0 && <div className="flex flex-wrap items-end gap-3">
      <label className="grow">Модель для копирования<select value={source} onChange={e => setSource(e.target.value)}>
        <option value="">Выберите модель</option>{sources.map(s => <option value={s.id} key={s.id}>{s.skuInternal} · {s.name}</option>)}
      </select></label>
      <button type="button" className="secondary" disabled={!source} onClick={clone}>Клонировать техкарту из другой модели</button>
    </div>}
    {error && <p role="alert" className="problem">{error}</p>}
    <DataTable data={rows} empty="Добавьте первую операцию или скопируйте готовую техкарту." columns={[
      ["№", (_, i) => <div className="flex items-center">{i + 1}
        <button type="button" aria-label="Выше" className="compact" disabled={!i} onClick={() => move(i, i - 1)}><ArrowUp size={16} /></button>
        <button type="button" aria-label="Ниже" className="compact" disabled={i === rows.length - 1} onClick={() => move(i, i + 1)}><ArrowDown size={16} /></button>
      </div>],
      ["Операция и оборудование", (r, i) => <div className="grid gap-1">
        <input aria-label="Операция" className="wide" required placeholder="Операция" value={r.name} onChange={e => update(i, { name: e.target.value })} />
        <input aria-label="Оборудование" placeholder="Оборудование" value={r.equipment} onChange={e => update(i, { equipment: e.target.value })} />
      </div>],
      ["Этап", (r, i) => <select aria-label="Этап" value={r.stage} onChange={e => update(i, { stage: e.target.value as Operation["stage"] })}>
        {Object.entries(stages).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
      </select>],
      ["Цена, ₽", (r, i) => <input required aria-label="Расценка" inputMode="decimal" value={r.rateRub} onChange={e => update(i, { rateRub: e.target.value })} />],
      ["Норма, с", (r, i) => <input aria-label="Норма в секундах" inputMode="numeric" value={r.normSeconds} onChange={e => update(i, { normSeconds: e.target.value })} />],
      ["Обязательна", (r, i) => <label className="check"><input aria-label="Обязательна" type="checkbox" checked={r.isRequired} onChange={e => update(i, { isRequired: e.target.checked })} /></label>],
      ["", (_, i) => removeButton(() => change(rows.filter((_, n) => n !== i)), "Удалить операцию")],
    ]} />
    <button className="secondary self-start" type="button" onClick={() => change([...rows,
      { name: "", equipment: "", rateRub: "", normSeconds: "", stage: "SEWING", isRequired: true },
    ])}>Добавить операцию</button>
  </fieldset>;
}

function Norms({ rows, change, sizes }: { rows: Norm[]; change: (rows: Norm[]) => void; sizes: string[] }) {
  function update(i: number, patch: Partial<Norm>) {
    change(updateRow(rows, i, patch));
  }
  if (!sizes.length) return <p>Сначала добавьте размеры модели.</p>;
  return <>
    <p>Укажите плановый расход на одно изделие каждого размера.</p>
    <DataTable data={rows} empty="Норм расхода пока нет." columns={[
      ["Размер", (r, i) => <select aria-label="Размер" value={r.size} onChange={e => update(i, { size: e.target.value })}>
        {sizes.map(size => <option key={size}>{size}</option>)}</select>],
      ["Вид", (r, i) => <select aria-label="Вид сырья" value={r.kind} onChange={e => update(i,
        e.target.value === "FABRIC" ? { kind: "FABRIC", unit: "M" } : { kind: "TRIM", unit: "PCS" })}>
        <option value="FABRIC">Ткань</option><option value="TRIM">Фурнитура</option></select>],
      ["Наименование", (r, i) => <input className="wide" required aria-label="Сырьё" value={r.material} onChange={e => update(i, { material: e.target.value })} />],
      ["Расход", (r, i) => <input required aria-label="Расход" inputMode="decimal" value={r.qty} onChange={e => update(i, { qty: e.target.value })} />],
      ["Ед.", (r, i) => <select aria-label="Единица" value={r.unit} onChange={e => update(i, { unit: e.target.value as Norm["unit"] })}>
        {Object.entries(units).map(([key, unit]) => (key !== "PCS" || r.kind === "TRIM") && <option key={key} value={key}>{unit}</option>)}</select>],
      ["", (_, i) => removeButton(() => change(rows.filter((_, n) => n !== i)), "Удалить норму")],
    ]} />
    <button className="secondary self-start" type="button" onClick={() => change([...rows,
      { size: sizes[0]!, kind: "FABRIC", material: "", unit: "M", qty: "" },
    ])}>Добавить норму</button>
  </>;
}

export function ModelEditor({ initial, clients, sources }: {
  initial?: ModelData; clients: Choice[]; sources: (Choice & { skuInternal: string })[];
}) {
  const [sizes, setSizes] = useState(initial?.sizes ?? []);
  const [colors, setColors] = useState(initial?.colors ?? []);
  const [operations, setOperations] = useState(initial?.operations ?? []);
  const [norms, setNorms] = useState(initial?.norms ?? []);
  const [tab, setTab] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function resize(next: string[]) {
    const kept = norms.filter(row => next.includes(row.size));
    if (kept.length !== norms.length && !confirm("Удалить нормы исключённых размеров?")) return;
    setSizes(next);
    setNorms(kept);
  }
  return <>
    <form className="stack" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      const fields = new FormData(event.currentTarget);
      const result = modelInput.safeParse({
        id: initial?.id, version: initial?.version, clientId: fields.get("clientId"), name: fields.get("name"),
        skuInternal: fields.get("skuInternal"), sizes, colors, operations, norms, removePhoto: fields.has("removePhoto"),
      });
      if (!result.success) {
        const [part, index] = result.error.issues[0]?.path ?? [];
        if (part === "operations" || part === "norms") {
          setTab(part === "operations" ? 0 : 1);
          setError("Проверьте строку " + (Number(index) + 1) + (part === "operations"
            ? ". Укажите название, расценку до копеек и целое число секунд или оставьте время пустым."
            : ". Укажите материал и расход больше нуля с точностью до тысячных."));
        } else setError("Заполните карточку, добавьте размер и цвет. Длина тега до 50 символов.");
        return;
      }
      const payload = new FormData();
      payload.set("model", JSON.stringify(result.data));
      const photo = fields.get("photo");
      if (photo instanceof File && photo.size) payload.set("photo", photo);
      setBusy(true);
      setError("");
      try {
        const response = await send("/api/models", payload);
        const saved: { id: string } = await response.json();
        window.location.replace("/dashboard/models/" + saved.id);
      } catch (reason) { setError(message(reason)); setBusy(false); }
    }}>
      <section className="sheet stack">
        <div className="fields">
          <label>Название модели<input required name="name" maxLength={200} defaultValue={initial?.name} /></label>
          <label>Внутренний артикул<input required name="skuInternal" maxLength={80} defaultValue={initial?.skuInternal} /></label>
          <ClientSelect clients={clients} initial={initial?.clientId} />
          <label>Фото или эскиз<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" /><small>JPEG, PNG или WebP до 5 МБ</small></label>
        </div>
        {initial?.hasPhoto && <div className="tools">
          <Image unoptimized src={"/api/models/photo?id=" + initial.id} alt="Фото модели" width={140} height={140} className="rounded-lg" />
          <label className="check"><input type="checkbox" name="removePhoto" />Удалить фото</label>
        </div>}
        <div className="fields">
          <Tags title="Размеры" values={sizes} change={resize} sizes />
          <Tags title="Цвета" values={colors} change={setColors} />
        </div>
      </section>
      <section className="sheet stack">
        <div className="tabs">{["Техкарта", "Нормы расхода сырья"].map((title, i) =>
          <button type="button" key={title} aria-pressed={tab === i} onClick={() => setTab(i)}>{title}</button>)}</div>
        {tab === 0 ? <Operations rows={operations} change={setOperations} sources={sources} />
          : <Norms rows={norms} change={setNorms} sizes={sizes} />}
      </section>
      {error && <p role="alert" className="problem">{error}</p>}
      <button className="action" disabled={busy}>{busy ? "Сохраняем…" : "Сохранить модель и техкарту"}</button>
    </form>
    {initial?.id && <Form url="/api/models" submit="Удалить модель" destination="/dashboard/models"
      confirmDelete={"Удалить модель «" + initial.name + "» вместе с техкартой и нормами?"}>
      <input type="hidden" name="id" value={initial.id} />
    </Form>}
  </>;
}
