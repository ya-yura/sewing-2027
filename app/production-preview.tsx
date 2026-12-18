"use client";

import Image from "next/image";
import { useState } from "react";
import s from "./promo.module.css";

const steps = [
  { title: "Раскрой", qty: 120, detail: "Крой разделён на 12 пачек по 10 изделий." },
  { title: "Пошив", qty: 90, detail: "9 пачек переданы в ОТК, ещё 3 в работе." },
  { title: "Упаковка", qty: 60, detail: "60 футболок упакованы, коды проверены." },
] as const;

export function ProductionPreview() {
  const [stage, select] = useState<(typeof steps)[number]>(steps[1]);
  return <section id="example" aria-label="Пример заказа" className={s.demo}>
    <div className={s.product}>
      <Image src="/promo/shirts.webp" width={620} height={620} alt="Стопка мятных футболок с вышивкой" unoptimized />
      <div>
        <p>Пример заказа № 214</p>
        <h2>120 футболок</h2>
        <span>Мята · S, M, L</span>
      </div>
    </div>
    <div className={s.tracker}>
      <div className={s.stages} role="group" aria-label="Этап заказа">
        {steps.map(step => <button key={step.title} type="button" aria-pressed={stage === step}
          onClick={() => select(step)}>{step.title}</button>)}
      </div>
      <div aria-live="polite" aria-atomic="true">
        <div className={s.numbers}><b>{stage.qty} из 120</b><span>{stage.qty / 120 * 100}%</span></div>
        <div className={s.meter} aria-hidden><span style={{ width: stage.qty / 120 * 100 + "%" }} /></div>
        <p>{stage.detail}</p>
      </div>
    </div>
  </section>;
}
