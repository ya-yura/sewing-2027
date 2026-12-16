"use client";

import { useEffect, useState } from "react";
import { expired, request } from "@/lib/terminal/api";
import type { Period } from "@/lib/terminal/types";

export function Report({ scope, revision, lock }: { scope: string; revision: number; lock: () => void }) {
  const [periods, setPeriods] = useState<Period[]>([]);
  const [selected, select] = useState(0);
  const [stale, setStale] = useState(false);
  useEffect(() => {
    let active = true;
    let busy = false;
    async function refresh() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const data = await request<Period[]>("/api/terminal/earnings", scope);
        if (active) { setPeriods(data); setStale(false); }
      } catch (error) {
        if (active && expired(error)) lock();
        else if (active) setStale(true);
      } finally { busy = false; }
    }
    void refresh();
    const timer = setInterval(refresh, 10000);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [scope, revision, lock]);
  const period = periods[selected];
  return <>
    <h1>Мой заработок</h1>
    {stale && <p className="notice warn">Нет связи. Начисления обновятся после подключения.</p>}
    {!period && !stale && <p>Загружаем начисления…</p>}
    {period && <>
      <div className="flex flex-wrap gap-2">
        {periods.map((row, i) => <button key={row.label} className="period" aria-pressed={i === selected} onClick={() => select(i)}>
          <span>{row.label}</span><span className="money">{row.total} ₽</span>
        </button>)}
      </div>
      <section className="sheet stack"><div className="station-bar">
        <h2>{period.label}</h2><strong className="money text-2xl">{period.total} ₽</strong>
      </div>
      {([["Пачки", period.bundles], ["Корректировки", period.adjustments]] as const).map(([title, rows]) =>
        <div className="grid gap-3" key={title}>
          <b>{title}</b>
          {!rows.length && <small>Записей пока нет</small>}
          {rows.map((row, i) => <div key={i} className="station-bar border-t pt-3">
            <div>{row.name}<small>{row.detail}</small></div>
            <b className="money">{row.amount} ₽</b>
          </div>)}
        </div>)}
      </section>
      <small>По Москве · Только подтверждённые операции</small>
    </>}
  </>;
}
