import { connection } from "next/server";
import { notFound } from "next/navigation";
import { authorized, identify } from "@/lib/portal/access";
import { orders, stock } from "@/lib/portal/data";
import { displayDate, moscowDate } from "@/lib/payroll/calc";
import { PeriodReport } from "@/components/period-report";
import { Refresh, Upload } from "./controls";

export const metadata = { title: "Кабинет заказчика · ШвейПоток", robots: { index: false, follow: false } };

export default async function Portal({ params }: { params: Promise<{ portalToken: string }> }) {
  await connection();
  const key = await params;
  const ref = await identify(key);
  if (!ref) notFound();
  const client = await authorized(ref.db, key);
  if (!client) notFound();
  const [list, rolls] = await Promise.all([orders(ref.db, client.id), stock(ref.db, client.id)]);
  const base = "/portal/" + key.portalToken;
  return <main className="workspace stack">
    <header className="bar">
      <div><p className="eyebrow">{client.tenant.name} · Кабинет заказчика</p><h1>{client.name}</h1></div>
      <div className="tools">
        <a className="text-link" href="/help?topic=customer" target="_blank" rel="noreferrer">Как пользоваться порталом</a>
        <Refresh />
      </div>
    </header>
    <div className="bar"><h2>Заказы · {list.length}</h2><a className="text-link" href="#stock">Остатки ткани ↓</a></div>
    {!list.length && <p>Заказов пока нет.</p>}
    {list.map(order => {
      const file = base + "/download?orderId=" + order.id + "&type=";
      return <section className="sheet stack" key={order.id}>
        <div className="bar">
          <div><small>Заказ № {order.number}</small><h2>{order.model}</h2></div>
          <b>{order.qty} шт. · до {displayDate(order.deadline)}</b>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[["Раскрой", order.cut], ["Пошив", order.sewn], ["Упаковка", order.packed], ["Проверка КИЗ", order.verified]].map(([label, percent]) =>
            <div key={label}><div className="bar text-sm"><span>{label}</span><b>{percent}%</b></div>
              <progress className="h-2 w-full accent-primary" aria-label={String(label)} value={percent} max={100} /></div>)}
        </div>
        <div className="tools border-t pt-4">
          <a className="secondary" href={file + "pdf"}>Отчёт по сырью · PDF</a>
          <a className="secondary" href={file + "xlsx"}>Отчёт по сырью · XLSX</a>
          <a className="secondary" href={file + "registry"}>Реестр КИ · XLSX</a>
        </div>
        <Upload path={base + "/upload"} orderId={order.id} />
      </section>;
    })}
    <section className="sheet stack" id="stock">
      <h2>Остатки ткани · {rolls.length} рул.</h2>
      {!rolls.length && <small>Ткани на складе нет.</small>}
      {rolls.map(row => <div key={row.roll} className="bar border-t pt-3">
        <div><b>{row.material} · {row.color}</b><small>Рулон {row.roll} · М-15 № {row.receipt}{row.lot && " · Партия " + row.lot}</small></div>
        <b className="tabular-nums">{row.remaining}</b>
      </div>)}
    </section>
    <section className="sheet"><PeriodReport today={moscowDate(new Date())} action={base + "/download"} /></section>
    <small>Работает на ШвейПоток</small>
  </main>;
}
