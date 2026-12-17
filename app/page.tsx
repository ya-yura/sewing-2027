import Link from "next/link";
import { ArrowRight, Boxes, ClipboardList, ScanLine, Scissors, Shirt, Wallet } from "lucide-react";
import { Brand } from "@/components/brand";
import { current } from "@/lib/auth/session";
import { plans } from "@/lib/billing/quotas";
import { ProductionPreview } from "./production-preview";

export const dynamic = "force-dynamic";
export const metadata = { title: "ШвейПоток — управление швейным производством" };

const features = [
  [ClipboardList, "Заказы и техкарты", "Планируйте по цветам и размерам. Заказ сохраняет расценки и нормы на момент запуска."],
  [Boxes, "Склад тканей", "Принимайте рулоны по М-15, сверяйте промер и отслеживайте остатки каждого заказчика."],
  [Scissors, "Раскрой", "Учитывайте настил и отходы. Создавайте пачки и печатайте маршрутные листы с QR."],
  [Shirt, "Работа швей", "Швея сканирует пачку и отмечает операции. При потере связи терминал хранит очередь."],
  [ScanLine, "ОТК и маркировка", "Печатайте этикетки, сверяйте коды «Честного знака» и собирайте изделия в короба."],
  [Wallet, "Сдельная зарплата", "Проверяйте начисления по пачкам, учитывайте авансы и выгружайте ведомости."],
] as const;

export default async function Home() {
  const context = await current().catch(() => null);
  const open = process.env.REGISTRATION_CLOSED !== "1";
  const entry = context ? (context.rights.ownWork ? "/terminal/work" : "/dashboard") : "/login";
  const start = open && !context;
  const action = <Link className="action" href={start ? "/register" : entry}>
    {start ? "Начать бесплатно" : context ? "Продолжить работу" : "Войти в кабинет"}<ArrowRight size={18} />
  </Link>;
  return <main className="mx-auto max-w-6xl px-4 sm:px-8">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b py-4">
      <Brand />
      <nav className="hidden items-center gap-7 font-bold md:flex">
        <a className="text-link" href="#features">Возможности</a>
        <a className="text-link" href="#plans">Тарифы</a>
        <Link className="text-link" href="/help">Справка</Link>
      </nav>
      <Link className="secondary" href={entry}>{context ? "К работе" : "Войти"}</Link>
    </header>
    <section className="grid items-center gap-9 py-9 sm:py-16 lg:grid-cols-[1.18fr_1fr] lg:gap-16">
      <div>
        <p className="mb-4 font-bold text-primary">Управление швейным производством</p>
        <h1 className="text-[clamp(2.4rem,5vw,4.25rem)] leading-[1.04] font-bold tracking-[-.045em]">
          Весь путь заказа<br />от рулона <span className="text-primary">до короба</span>
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
          Видите, сколько изделий в работе, сколько ткани осталось и сколько заработала каждая швея. У каждого предприятия свой кабинет, сотрудники и заказы.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          {action}
          <Link className="secondary" href="/terminal"><ScanLine size={19} />Терминал цеха</Link>
        </div>
        {start && <p className="mt-3 text-sm text-muted-foreground">14 дней PRO без карты. Затем START без списаний.</p>}
        <div className="mt-6 flex flex-wrap gap-5 text-sm"><Link className="text-link" href="/help">Попробовать учебный скан →</Link>
          <a className="text-link md:hidden" href="#plans">Тарифы ↓</a></div>
      </div>
      <ProductionPreview />
    </section>
    <section id="features" className="scroll-mt-4 border-t py-12">
      <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Как работает цех</h2>
      <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map(([Icon, title, body]) => <article key={title} className="sheet">
          <Icon className="mb-5 text-primary" size={28} />
          <h3 className="text-xl font-bold">{title}</h3>
          <p className="mt-2 leading-relaxed text-muted-foreground">{body}</p>
        </article>)}
      </div>
    </section>
    <section id="plans" className="scroll-mt-4 border-t py-12">
      <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Тарифы для вашего цеха</h2>
      <p className="mt-3 text-muted-foreground">Владелец не входит в лимит активных сотрудников.</p>
      <div className="my-7 grid gap-4 md:grid-cols-3">
        {(["START", "PRO", "FACTORY"] as const).map(tier => <article key={tier}
          className={"rounded-2xl border p-6 " + (tier === "PRO" ? "bg-[#103e37] text-white" : "bg-card")}>
          <h3 className="text-xl font-bold">{tier}</h3>
          <p className="mt-4 text-2xl font-bold">До {plans[tier].employees} сотрудников</p>
          <p className="mt-3">Заказы, склад, раскрой, терминал и зарплата.</p>
          <p className="mt-3">{plans[tier].kiz ? "Маркировка КИЗ, портал заказчика и поддержка Telegram." : "Без маркировки и портала заказчика."}</p>
          <p className="mt-5 border-t pt-4 font-bold">{tier === "START" ? "Без оплаты" : tier === "PRO" ? "14 дней бесплатно" : "Для больших команд"}</p>
        </article>)}
      </div>
      <p className="max-w-3xl text-muted-foreground">После пробного периода без продления действуют лимиты START. Ваши данные сохраняются. Подключение расширенных тарифов согласуется отдельно.</p>
    </section>
    <section className="bar rounded-2xl bg-secondary p-6 sm:p-10">
      <div className="max-w-xl"><h2 className="text-2xl font-bold">{start ? "Откройте свой цех" : "Начните смену"}</h2>
        <p className="mt-2">{start ? "Владельцу понадобятся почта и ИНН организации. После регистрации «Первая смена» проведёт по семи шагам до первого начисления." : "Для сотрудников доступ выдаёт владелец цеха."}</p></div>
      {action}
    </section>
    <footer className="bar py-8"><Link href="/help" className="text-link">Справка и инструкции</Link>
      <Link href="/terminal" className="text-link">Вход для сотрудников</Link>
      {start && <Link href="/register" className="text-link">Зарегистрировать цех</Link>}
    </footer>
  </main>;
}
