import Link from "next/link";
import { FirstShift } from "./first-shift";
import { cabinet } from "@/lib/auth/session";
import { staff } from "@/lib/auth/rbac";
import { productionLinks, sectionKeys, sections } from "@/lib/sections";

export default async function Overview() {
  const { rights, shop, db, plan, fullName } = await cabinet();
  const active = rights.manageShop ? await db.user.count({ where: { ...staff, isActive: true } }) : 0;
  return <div className="stack">
    <header><p className="eyebrow">Рабочий кабинет</p><h1>{shop.name}</h1></header>
    {rights.manageShop ? <FirstShift db={db} /> : <Link href="/help" className="sheet bar">
      <b>С чего начать · Инструкции для моей роли</b><span className="text-link">Открыть справку →</span>
    </Link>}
    {rights.manageShop ? <div className="tiles">
      <Link className="sheet stack" href="/dashboard/employees">
        <p>Активные сотрудники</p><strong className="metric">{active} из {plan.employees}</strong>
        <b className="text-link">Управление сотрудниками →</b>
      </Link>
      <Link className="sheet stack" href="/dashboard/profile">
        <p>Действующий тариф</p><strong className="metric">{plan.tier}</strong>
        <b className="text-link">Профиль и код цеха →</b>
      </Link>
    </div> : <h2>{fullName}</h2>}
    <div className="sheet stack">
      <h2>Разделы</h2>
      {productionLinks(rights).map(([path, title]) =>
        <Link className="row-link" key={path} href={path}>{title}<span>→</span></Link>)}
      {sectionKeys.filter(key => rights[key]).map(key =>
        <Link className="row-link" href={"/dashboard/" + key} key={key}>{sections[key]}<span>→</span></Link>)}
    </div>
  </div>;
}
