"use client";

import { useState } from "react";
import { Check, ChevronDown, CircleHelp, Printer, ScanLine, Search } from "lucide-react";
import { audiences, findTopics, type Audience } from "@/lib/guide";
import Decimal from "decimal.js";

function Practice() {
  const [phase, change] = useState<"ready" | "scan" | "paid">("ready");
  const [checked, select] = useState(false);
  const sum = new Decimal("10.50").mul(10).toFixed(2);
  return <section className="rounded-2xl bg-[#103e37] p-5 text-white sm:p-7 print:hidden">
    <div className="bar">
      <div>
        <p className="mb-1 text-sm font-bold text-[#a9e5cd]">Учебная пачка · 1 минута</p>
        <h2>Как швея отмечает работу</h2>
        <p className="mt-1 text-sm">Без камеры, записи в заказ и реальных начислений.</p>
      </div>
      {phase === "ready" && <button className="secondary" onClick={() => change("scan")}><ScanLine />Пробный скан</button>}
    </div>
    {phase !== "ready" && <div className="stack mt-5 rounded-xl bg-card p-4 text-foreground">
      <strong>Платье · Мята · S · 10 шт.</strong>
      {phase === "scan" ? <>
        <p>Представьте, что вы втачали рукава. Отметьте только свою операцию и проверьте сумму.</p>
        <label className="check text-muted-foreground"><input type="checkbox" checked disabled />Стачать плечи · Уже выполнено</label>
        <label className="check"><input type="checkbox" checked={checked} onChange={e => select(e.target.checked)} />Втачать рукав · 10,50 ₽ за изделие</label>
        <button className="action disabled:cursor-default" disabled={!checked} onClick={() => change("paid")}>
          {checked ? "Выполнено (+" + sum + " ₽)" : "Выберите операцию"}
        </button>
      </> : <>
        <p role="status"><b>Верно! 10 × 10,50 ₽ = {sum.replace(".", ",")} ₽.</b> В рабочем терминале результат появится в «Моём заработке». Здесь данные не сохраняются.</p>
        <button className="secondary" onClick={() => { select(false); change("ready"); }}>Повторить упражнение</button>
      </>}
    </div>}
  </section>;
}

export function Handbook({ initial, role }: { initial?: string; role?: Audience }) {
  const [audience, filter] = useState<Audience | "">(role ?? "");
  const [query, search] = useState("");
  const [opened, show] = useState(initial);
  const topics = findTopics(query, audience);
  return <>
    {(!initial || !opened) && audience !== "CLIENT" && !query && <Practice />}
    <div className="grid gap-3 sm:grid-cols-[1fr_14rem] print:hidden">
      <label>Найти инструкцию
        <span className="relative"><Search size={18} className="absolute top-3.5 left-3 text-muted-foreground" />
          <input type="search" placeholder="Например, М-15, брак или ПИН" className="pl-10!" value={query}
            onChange={e => { search(e.target.value); show(undefined); }} /></span>
      </label>
      <label>Для кого
        <select value={audience} onChange={e => { filter(e.target.value as Audience | ""); show(undefined); }}>
          <option value="">Все роли</option>
          {Object.entries(audiences).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
      </label>
    </div>
    <div className="bar print:hidden">
      <small role="status">Инструкций найдено — {topics.length}</small>
      {audience && <a className="text-link" href={"/help/manual/" + audience} download>PDF · {audiences[audience]}</a>}
      {(audience || query || opened) && <button className="text-link" onClick={() => { search(""); filter(""); show(undefined); }}>Показать все</button>}
    </div>
    {!topics.length && <div className="sheet">Совпадений нет. Сократите запрос или выберите «Все роли».</div>}
    <div className="grid gap-3">
      {[...topics].sort((a, b) => Number(b.id === initial) - Number(a.id === initial)).map(t => {
        const active = opened === t.id;
        return <article key={t.id} className={"rounded-xl border bg-card print:border-0 " + (active ? "border-primary" : "print:hidden")}>
          <h2><button aria-expanded={active} aria-controls={t.id} className="flex w-full items-center justify-between gap-3 p-5 text-left sm:px-7"
            onClick={() => show(active ? undefined : t.id)}>
            <span>{t.title}<span className="mt-1 block text-sm font-normal tracking-normal text-muted-foreground">{t.issue}</span></span>
            <ChevronDown className={"shrink-0 text-primary print:hidden " + (active ? "rotate-180" : "")} />
          </button></h2>
          <div id={t.id} hidden={!active}>
            <div className="stack px-5 pb-6 sm:px-7">
              <p>{t.goal}</p>
              <ol className="grid gap-4">{t.steps.map((step, i) => <li key={step} className="flex gap-3">
                <b className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm text-white print:text-primary">{i + 1}</b>
                <p>{step}</p>
              </li>)}</ol>
              <div className="flex gap-3 rounded-xl bg-secondary p-4"><Check className="shrink-0" /><p>{t.check}</p></div>
              <div className="flex gap-3 rounded-xl bg-amber-50 p-4"><CircleHelp className="shrink-0" /><p><b>{t.issue}</b><br />{t.remedy}</p></div>
              <button className="secondary self-start print:hidden" onClick={() => window.print()}><Printer size={18} />Распечатать памятку</button>
            </div>
          </div>
        </article>;
      })}
    </div>
  </>;
}
