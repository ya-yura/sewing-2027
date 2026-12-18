import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, Check, ChevronDown, Menu, ScanLine, Scissors } from "lucide-react";
import { current } from "@/lib/auth/session";
import { plans } from "@/lib/billing/quotas";
import { ProductionPreview } from "./production-preview";
import s from "./promo.module.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "ШвейПоток — управление швейным производством",
  description: "Следите за заказами от раскроя до упаковки, учитывайте остатки ткани и рассчитывайте сдельную зарплату в одном кабинете.",
};

const features = [
  ["order", "Заказы и техкарты", "Задайте размеры, цвета и операции. В заказе останутся нормы и расценки, которые действовали на момент запуска."],
  ["fabric", "Склад тканей", "Сверяйте промер с накладной М-15. В любой момент видно, сколько ткани каждого заказчика осталось в рулонах."],
  ["cut", "Раскрой", "Отмечайте расход ткани и отходы. Разделите крой на пачки и распечатайте для каждой маршрутный лист с QR-кодом."],
  ["sew", "Пошив", "Швея сканирует пачку и отмечает свою операцию. Если пропадёт связь, терминал сохранит отметки до подключения."],
  ["pack", "ОТК и упаковка", "Проверяйте качество, печатайте этикетки и собирайте короба. На PRO и FACTORY можно сверять коды «Честного знака»."],
  ["pay", "Сдельная зарплата", "Проверьте начисления по каждой пачке, учтите авансы и премии, затем выгрузите ведомость для выплаты."],
] as const;

const tiers = [
  ["START", "Бесплатно", "Для небольшого цеха"],
  ["PRO", "14 дней бесплатно", "Для цеха с маркировкой"],
  ["FACTORY", "По договорённости", "Для большого производства"],
] as const;

function Logo() {
  return <Link href="/" className={s.logo}><Scissors aria-hidden size={30} strokeWidth={2.5} />ШвейПоток</Link>;
}

export default async function Home() {
  const context = await current().catch(() => null);
  const entry = context ? (context.rights.ownWork ? "/terminal/work" : "/dashboard") : "/login";
  const start = process.env.REGISTRATION_CLOSED !== "1" && !context;
  const action = <Link className={s.primary} href={start ? "/register" : entry}>
    {start ? "Начать бесплатно" : context ? "Продолжить работу" : "Войти в кабинет"}<ArrowRight size={20} aria-hidden />
  </Link>;
  const links = <>
    <a href="#example">Пример заказа</a>
    <a href="#features">Возможности</a>
    <a href="#plans">Тарифы</a>
    <Link href="/help">Справка</Link>
  </>;
  const terminal = <Link className={s.terminal} href="/terminal"><ScanLine size={20} aria-hidden />Терминал цеха</Link>;
  return <div className={s.site}>
    <header className={s.header}>
      <Logo />
      <nav className={s.links} aria-label="Разделы страницы">{links}</nav>
      <div className={s.entries}>
        {terminal}
        <Link className={s.login} href={entry}>{context ? "К работе" : "Войти"}</Link>
        <details className={s.menu}>
          <summary aria-label="Меню"><Menu aria-hidden /></summary>
          <nav aria-label="Навигация">{links}{terminal}</nav>
        </details>
      </div>
    </header>
    <main>
      <section className={s.hero}>
        <div className={s.intro}>
          <h1>Весь швейный цех<br /><span>как на ладони
            <svg viewBox="0 0 470 26" preserveAspectRatio="none" aria-hidden>
              <path d="M4 23 Q140 -4 407 11 C462 14 460 19 448 20 Q428 21 397 11" />
            </svg>
          </span></h1>
          <p>Ведите заказы от раскроя до упаковки. В одном кабинете видно, сколько изделий готово, сколько ткани осталось и сколько заработала каждая швея.</p>
          <div className={s.actions}>{action}
            <a className={s.secondary} href="#example">Посмотреть пример <ArrowDown size={18} aria-hidden /></a>
          </div>
          {start && <p className={s.note}><Check size={17} aria-hidden />14 дней PRO без карты. Затем бесплатный START.</p>}
        </div>
        <Image src="/promo/atelier.webp" width={1254} height={1254} alt="Швейная машина с бирюзовой тканью, катушками ниток и сантиметровой лентой"
          className={s.machine} preload unoptimized />
      </section>

      <ProductionPreview />

      <section id="features" className={s.block}>
        <h2>Как работает цех</h2>
        <div className={s.features}>
          {features.map(([illustration, title, body]) => <article key={illustration}>
            <Image src={"/promo/" + illustration + ".webp"} alt="" width={350} height={350} unoptimized />
            <h3>{title}</h3>
            <p>{body}</p>
          </article>)}
        </div>
        <div className={s.practice}>
          <ScanLine size={34} aria-hidden />
          <div><h3>Попробуйте поработать на терминале</h3>
            <p>Отметьте одну операцию и посмотрите, как считается заработок. Без регистрации и камеры.</p></div>
          <Link className={s.secondary} href="/help">Пробный скан <ArrowRight size={18} aria-hidden /></Link>
        </div>
      </section>

      <section id="plans" className={s.block}>
        <h2>Тарифы для вашего цеха</h2>
        <p>Во всех тарифах есть заказы, техкарты, склад, раскрой, терминал и расчёт зарплаты.</p>
        <div className={s.plans}>
          {tiers.map(([tier, terms, audience]) => <article key={tier} className={tier === "PRO" ? s.pro : ""}>
            <div className={s.planTitle}>
              <h3>{tier}</h3>
              <Image src={"/promo/" + tier.toLowerCase() + ".webp"} alt="" width={210} height={210} unoptimized />
            </div>
            <p>{audience}</p>
            <strong>До {plans[tier].employees} сотрудников</strong>
            <ul>
              <li><Check aria-hidden />Учёт производства</li>
              {plans[tier].kiz && <li><Check aria-hidden />Маркировка КИЗ</li>}
              {plans[tier].portal && <li><Check aria-hidden />Портал заказчика</li>}
            </ul>
            <b>{terms}</b>
          </article>)}
        </div>
        <details className={s.question}>
          <summary>Что будет через 14 дней?<ChevronDown aria-hidden /></summary>
          <p>Без продления цех перейдёт на START. Данные и сотрудники сохранятся, списаний не будет. Маркировка и портал заказчика станут недоступны. Подключение PRO и FACTORY согласуется отдельно.</p>
        </details>
        <details className={s.question}>
          <summary>Кого учитывают в лимите сотрудников?<ChevronDown aria-hidden /></summary>
          <p>Только активных сотрудников, без владельца. Если лимит исчерпан, добавить или активировать сотрудника можно после освобождения места или перехода на более высокий тариф.</p>
        </details>
        <details className={s.question}>
          <summary>Кто увидит мои заказы и расценки?<ChevronDown aria-hidden /></summary>
          <p>У каждого предприятия отдельный кабинет. Владелец назначает роли сотрудникам и может скрыть цену договора от технолога. Швея в терминале видит свои операции и начисления.</p>
        </details>
      </section>

      <section className={s.finish}>
        <Image src="/promo/launch.webp" alt="" width={310} height={310} unoptimized />
        <div>
          <h2>{start ? "Запустите первый заказ" : "Начните смену"}</h2>
          <p>{start ? "Для регистрации нужны почта и ИНН организации. В кабинете «Первая смена» проведёт вас от настройки цеха до первого начисления." : "Войдите в свой кабинет или получите доступ у владельца цеха."}</p>
        </div>
        {action}
      </section>
    </main>
    <footer className={s.footer}><Logo />{terminal}
      <Link href="/help">Справка и инструкции</Link>
      {start && <Link href="/register">Зарегистрировать цех</Link>}
    </footer>
  </div>;
}
