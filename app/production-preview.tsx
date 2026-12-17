"use client";

import { useState } from "react";
import { Check } from "lucide-react";

const steps = [
  ["Раскрой", "120", "12 пачек по 10 изделий"],
  ["Пошив", "90", "9 пачек переданы в ОТК"],
  ["Упаковка", "60", "60 кодов проверены"],
] as const;

export function ProductionPreview() {
  const [index, setIndex] = useState(1);
  const [stage, qty, detail] = steps[index]!;
  return <section aria-label="Пример заказа" className="relative overflow-hidden rounded-[1.75rem] bg-[#103e37] p-5 text-white shadow-xl sm:p-7">
    <div className="flex items-center justify-between gap-3">
      <b className="text-lg">Заказ № 214</b>
      <span className="rounded-full bg-white/10 px-3 py-1 text-sm text-[#d1ede2]">Пример</span>
    </div>
    <div className="my-5 flex items-center justify-between gap-3">
      <svg viewBox="0 0 180 178" aria-hidden className="w-[45%] max-w-48">
        <defs>
          <pattern id="grid" width="14" height="14" patternUnits="userSpaceOnUse"><path d="M0 14V0H14" fill="none" stroke="#64a893" opacity=".5"/></pattern>
        </defs>
        <rect width="180" height="178" fill="url(#grid)" />
        <g stroke="#cff3df" strokeWidth="1.6" strokeLinejoin="round">
          <path fill="#278271" d="M70 15Q90 22 110 15L145 32L171 81L143 96L133 78L135 158Q90 166 45 158L47 78L37 96L9 81L35 32Z"/>
          <path fill="none" d="M70 15Q90 52 110 15M64 18Q90 65 116 18M35 32Q55 48 47 78M145 32Q125 48 133 78"/>
          <path strokeDasharray="3 3" fill="none" d="M45 151Q90 159 135 151M13 74L40 89M167 74L140 89M99 63H122V85L111 90L99 85Z"/>
        </g>
        <path d="M45 170H135M45 166V174M135 166V174" stroke="#ffc97b" />
      </svg>
      <div className="flex-1 pl-2">
        <p className="text-sm text-[#afd8c9]">Модель Ф-12</p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Футболка</h2>
        <p className="mt-2">Мята · S, M, L</p>
        <p className="mt-1 font-bold text-[#ffd79e]">120 изделий</p>
      </div>
    </div>
    <div className="flex gap-1 rounded-xl bg-black/20 p-1">
      {steps.map(([title], i) => <button type="button" key={title} aria-pressed={i === index} onClick={() => setIndex(i)}
        className="min-h-11 flex-1 cursor-pointer rounded-lg px-1 text-sm font-bold aria-pressed:bg-card aria-pressed:text-primary">{title}</button>)}
    </div>
    <div className="mt-4 rounded-xl bg-card p-4 text-foreground" aria-live="polite">
      <div className="flex justify-between gap-2 font-bold"><span>{stage}</span><span>{qty} из 120</span></div>
      <div className="mt-3 flex gap-1" aria-hidden>{Array.from({length: 12}, (_, i) =>
        <span key={i} className={"h-2 flex-1 rounded-full " + (i * 10 < Number(qty) ? "bg-[#148778]" : "bg-border")} />)}</div>
      <div className="mt-3 flex items-center gap-2 text-sm"><Check size={16} className="text-primary" />{detail}</div>
    </div>
  </section>;
}
