"use client";

import { useEffect, useRef, useState } from "react";
import { FileSpreadsheet, Files, LockKeyhole, Plus, X } from "lucide-react";
import { ChoiceSelect, DataTable } from "@/components/data-table";
import { message, send } from "@/components/form";
import { columns, day, displayDate, headings, isClosed, iso, labels, rub, types,
  type Detail, type Employee, type Filter, type Range } from "@/lib/payroll/calc";
import type { Statement } from "@/lib/payroll/report";
import { BundlePicker } from "./picker";

type Props = {
  range: Filter; report: Statement; options: (Range & { title: string })[]; owner: boolean; today: string;
};

function params({ start, end, userId }: Filter) {
  return new URLSearchParams({ start, end, ...(userId ? { userId } : {}) }).toString();
}
function download(range: Filter, type: "pdf" | "xlsx") {
  return "/api/payroll/export?format=" + type + "&" + params(range);
}
function EmployeeSelect({ people, initial, all = false }: { people: Employee[]; initial?: string; all?: boolean }) {
  return <ChoiceSelect name="userId" label="Сотрудник" items={people} initial={initial} required={!all}
    placeholder={all ? "Все сотрудники" : "Выберите сотрудника"} />;
}

export function Payroll({ range, report, options, owner, today }: Props) {
  const { start, end } = range;
  const { rows, closed, employees, totals } = report;
  const [dialog, open] = useState<Employee | "new">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef<HTMLDialogElement>(null);
  const caption = displayDate(start) + " — " + displayDate(end);
  let available = start;
  for (const period of closed) {
    if (period.start > available) break;
    if (period.end >= end) { available = ""; break; }
    available = iso(new Date(Date.parse(period.end) + day));
  }
  const initial = today >= start && today <= end && !isClosed(today, closed) ? today : available;

  function show(employee?: Employee) {
    setError("");
    open(employee ?? "new");
    ref.current?.showModal();
  }
  async function change(path: string, data: object, method = "POST") {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await send("/api/payroll/" + path, data, method);
      window.location.reload();
    } catch (reason) { setError(message(reason)); setBusy(false); }
  }
  return <div className="stack">
    <header className="bar">
      <div><p className="eyebrow">Расчётная ведомость</p><h1>Зарплата</h1></div>
      {!!rows.length && <div className="tools">
        <a className="secondary" href={download(range, "xlsx")}><FileSpreadsheet size={18} />Ведомость XLSX</a>
        <a className="secondary" target="_blank" rel="noopener" href={download(range, "pdf")}><Files size={18} />Листки PDF</a>
      </div>}
    </header>
    <form className="sheet stack" method="get" onSubmit={event => {
      const form = event.currentTarget;
      const data = new FormData(form);
      if (String(data.get("start")) > String(data.get("end"))) {
        event.preventDefault();
        setError("Начало периода не может быть позже окончания.");
      }
    }}>
      <div className="tools">{options.map(option => <a key={option.title}
        className={option.start === start && option.end === end ? "chip font-bold" : "compact text-sm"}
        href={"?" + params({ ...option, userId: range.userId })}>{option.title}</a>)}</div>
      <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1.6fr_auto]">
        <label>С<input name="start" type="date" required defaultValue={start} /></label>
        <label>По включительно<input name="end" type="date" required defaultValue={end} /></label>
        <EmployeeSelect people={employees} initial={range.userId} all />
        <button className="action">Применить</button>
      </div>
    </form>
    <section className="sheet stack">
      <div className="bar">
        <div><p className="eyebrow">К выплате · {caption}</p><strong className="metric">{rub(totals.total)} ₽</strong></div>
        {initial && !!rows.length && <button className="action" disabled={busy} onClick={() => show()}>
          <Plus size={20} />Добавить корректировку</button>}
      </div>
      {closed.length > 0 && <div className="tools">{closed.map(row =>
        <a className="chip" href={"?" + params({ ...row, userId: range.userId })} key={row.start}>
          <LockKeyhole size={15} />Закрыто · {displayDate(row.start)} — {displayDate(row.end)}
        </a>)}</div>}
      <DataTable data={rows} empty="Нет сотрудников для выбранного фильтра." columns={[
        ["Сотрудник", row => <button className="text-link text-left" onClick={() => show(row)}>{row.name}</button>],
        ...columns.map((key): [string, (row: typeof totals) => React.ReactNode] => [
          headings[key], row => <span className={"block whitespace-nowrap text-right" + (key === "total" ? " font-bold" : "")}>
            {rub(row[key])}</span>,
        ]),
      ]} />
      <small>Все суммы в рублях. Нажмите на имя для просмотра операций и корректировок.</small>
      {owner && !closed.length && <div className="bar border-t pt-4">
        <small>Закрытие действует на весь цех и запрещает новые начисления за эти даты.</small>
        <button className="secondary" disabled={busy} onClick={() => {
          if (window.confirm("Закрыть период " + caption + " для всего цеха? Изменить начисления за эти даты будет нельзя."))
            void change("close", { start, end });
        }}><LockKeyhole size={17} />Закрыть период</button>
      </div>}
      {!dialog && error && <p className="problem" role="alert">{error}</p>}
    </section>
    <dialog ref={ref} aria-labelledby="payroll-title" className="m-auto max-h-[92dvh] w-[95vw] max-w-4xl rounded-2xl bg-card p-5 text-foreground shadow-xl backdrop:bg-black/40 sm:p-7"
      onClose={() => { open(undefined); setError(""); }}>
      <div className="stack">
        <div className="bar">
          <div><p className="eyebrow">{caption}</p><h2 id="payroll-title">{dialog && dialog !== "new" ? dialog.name : "Новая корректировка"}</h2></div>
          <button type="button" className="compact cursor-pointer" aria-label="Закрыть окно" onClick={() => ref.current?.close()}><X /></button>
        </div>
        {dialog === "new" ? <AdjustmentForm {...{ initial, range, closed, employees, busy, change }} />
          : dialog && <Breakdown {...{ range, closed, busy, change }} person={dialog} />}
        {error && <p role="alert" className="problem">{error}</p>}
      </div>
    </dialog>
  </div>;
}

type EditorProps = {
  range: Filter; closed: Range[]; busy: boolean;
  change: (path: string, data: object, method?: string) => Promise<void>;
};

function AdjustmentForm({ initial, employees, range, closed, busy, change }: EditorProps & {
  initial: string; employees: Employee[];
}) {
  const { start, end } = range;
  const [date, setDate] = useState(initial);
  return <form className="stack" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (!data.get("bundleId")) data.delete("bundleId");
    void change("adjustments", Object.fromEntries(data));
  }}>
    <div className="fields">
      <EmployeeSelect people={employees} initial={range.userId} />
      <label>Дата<input type="date" name="periodDate" required min={start} max={end} value={date}
        onChange={event => setDate(event.target.value)} /></label>
      <label>Тип<select name="type">{types.map(key => <option key={key} value={key}>{labels[key]}</option>)}</select></label>
      <label>Сумма, ₽<input required inputMode="decimal" name="amountRub" pattern="[0-9]{1,10}([.,][0-9]{1,2})?" placeholder="0,00" /></label>
    </div>
    <small>Введите положительную сумму. Брак и аванс вычитаются автоматически.</small>
    <label>Причина<input required name="reason" maxLength={500} pattern=".*\S.*" /></label>
    <BundlePicker />
    {isClosed(date, closed) && <p className="problem">На эту дату период закрыт.</p>}
    <button className="action" disabled={busy || isClosed(date, closed)}>Сохранить корректировку</button>
  </form>;
}

function Breakdown({ person, range, closed, busy, change }: EditorProps & { person: Employee }) {
  const [detail, setDetail] = useState<Detail>();
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/payroll/details?" + params({ ...range, userId: person.id }),
          { signal: controller.signal, cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        setDetail(result);
      } catch (reason) { if (!controller.signal.aborted) setLoadError(message(reason)); }
    }
    void load();
    return () => controller.abort();
  }, [person.id, range]);
  return <>
    <div className="tools"><a className="secondary" target="_blank" rel="noopener" href={download({ ...range, userId: person.id }, "pdf")}>
      Расчётный листок PDF</a></div>
    {detail ? <>
      <h3 className="font-bold">Сдельные операции</h3>
      <DataTable data={detail.logs} columns={[
        ["Дата", row => displayDate(row.date)], ["Пачка и заказ", row => row.bundle],
        ["Операция", row => row.operation], ["Шт.", row => row.qty],
        ["Расценка, ₽", row => rub(row.rate)], ["Сумма, ₽", row => rub(row.amount)],
      ]} />
      <h3 className="font-bold">Корректировки</h3>
      <DataTable data={detail.changes} columns={[
        ["Дата", row => displayDate(row.date)], ["Тип", row => labels[row.type]], ["Причина", row => row.reason],
        ["Пачка и заказ", row => row.bundle ?? "—"], ["Сумма, ₽", row => rub(row.amount)],
        ["", row => isClosed(row.date, closed) ? "Закрыто" : <button className="danger" disabled={busy}
          onClick={() => { if (window.confirm("Удалить корректировку «" + row.reason + "»?"))
            void change("adjustments", { id: row.id }, "DELETE"); }}>Удалить</button>],
      ]} />
    </> : loadError ? <p className="problem">{loadError}</p> : <p>Загружаем начисления…</p>}
  </>;
}
