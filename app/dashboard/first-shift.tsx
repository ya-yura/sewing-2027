import Link from "next/link";
import { ArrowRight, BookOpen, Check, ChevronDown, ScanLine } from "lucide-react";
import { firstShift } from "@/lib/first-shift";
import type { TenantDb } from "@/lib/db";

const tasks = [
  ["staff", "Добавьте швею", "Укажите имя, табельный номер и личный ПИН. Подготовьте бейдж или передайте код цеха и ПИН лично.", "Добавить сотрудника", "/dashboard/employees"],
  ["client", "Заведите заказчика", "Подготовьте договор и контакты представителя. Модель и рулоны нужно привязать к одной карточке.", "Открыть заказчиков", "/dashboard/clients"],
  ["model", "Составьте техкарту модели", "Добавьте цвета, размеры и хотя бы одну операцию с расценкой за изделие. Проверьте нормы расхода.", "Добавить модель", "/dashboard/models/new"],
  ["stock", "Примите первый рулон", "Возьмите накладную М-15. Укажите договор и фактический промер ткани этого заказчика.", "Открыть склад", "/dashboard/warehouse"],
  ["order", "Создайте заказ с операциями", "Проверьте техкарту и заполните матрицу по цветам и размерам. При сохранении заказ запомнит текущие расценки.", "Новый заказ", "/dashboard/orders/new"],
  ["cut", "Проведите раскрой", "Откройте заказ и выберите «Акт раскроя». Укажите расход и размер пачки. Распечатайте маршрутные листы.", "Выбрать заказ", "/dashboard/orders"],
  ["scan", "Получите первый скан", "Передайте пачку швее. После работы она входит на своём устройстве, сканирует QR листа и подтверждает операцию.", "Инструкция для швеи", "/help?topic=scan"],
] as const;

export async function FirstShift({ db }: { db: TenantDb }) {
  const done = await firstShift(db);
  const count = Object.values(done).filter(Boolean).length;
  const next = tasks.find(([key]) => !done[key]);
  return <details className="group rounded-2xl border bg-card shadow-sm" open={!!next}>
    <summary className="flex cursor-pointer list-none items-center gap-4 p-5 sm:p-7">
      <div className="grow">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <strong className="text-xl">{next ? "Первая смена" : "Первая смена пройдена"}</strong>
          <b className="text-sm text-primary">{count} из {tasks.length}</b>
        </div>
        <div className="flex gap-1" aria-hidden>{tasks.map(([key]) => <span key={key}
          className={"h-1.5 flex-1 rounded-full " + (done[key] ? "bg-primary" : "bg-border")} />)}</div>
      </div>
      <ChevronDown aria-hidden className="shrink-0 group-open:rotate-180" />
    </summary>
    <div className="grid gap-5 px-5 pb-5 sm:px-7 sm:pb-7 md:grid-cols-2">
      <div className="flex flex-col gap-4 rounded-xl bg-[#103e37] p-5 text-white">
        <p className="text-sm font-bold text-[#a9e5cd]">{next ? "Следующий шаг" : "Первое начисление"}</p>
        <h2>{next?.[1] ?? "Сверьте выработку"}</h2>
        <p>{next?.[2] ?? "Откройте строку швеи в ведомости. Сопоставьте сумму с расценкой и числом изделий в пачке."}</p>
        <Link className="secondary mt-auto" href={next?.[4] ?? "/dashboard/payroll"}>{next?.[3] ?? "Открыть зарплату"}<ArrowRight size={18} /></Link>
        <Link href="/help" className="flex items-center justify-center gap-2 text-sm font-bold hover:underline"><ScanLine size={18} />Попробовать учебный скан</Link>
      </div>
      <div>
        <ol>{tasks.map(([key, title], i) => <li key={key}>
          <Link className="flex min-h-10 items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted" href={"/help?topic=" + key}>
            <span className={"grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold " +
              (done[key] ? "bg-secondary text-primary" : next?.[0] === key ? "bg-primary text-white" : "border")}>
              {done[key] ? <><Check size={15} /><span className="sr-only">Готово</span></> : i + 1}</span>
            <span className={next?.[0] === key ? "font-bold" : ""}>{title}</span>
            <BookOpen size={16} className="ml-auto shrink-0 text-muted-foreground" />
          </Link>
        </li>)}</ol>
        <small className="mt-2 px-2">Шаги отмечаются по данным цеха. Нажмите на шаг для подсказки.</small>
      </div>
    </div>
  </details>;
}
