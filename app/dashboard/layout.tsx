import Link from "next/link";
import { HelpLink } from "./help-link";
import { Brand } from "@/components/brand";
import { SessionControls } from "@/components/session-controls";
import { cabinet } from "@/lib/auth/session";
import { roles } from "@/lib/auth/rbac";
import { productionLinks, sectionKeys, sections } from "@/lib/sections";

export default async function Dashboard({ children }: { children: React.ReactNode }) {
  const { shop, session, fullName, rights } = await cabinet();
  return <div className="cabinet">
    <aside>
      <Brand />
      <nav aria-label="Меню кабинета">
        <Link href="/dashboard">Обзор</Link>
        <HelpLink />
        {rights.manageShop && <>
          <Link href="/dashboard/employees">Сотрудники</Link>
          <Link href="/dashboard/profile">Профиль цеха</Link>
        </>}
        {productionLinks(rights).map(([path, title]) =>
          <Link key={path} href={path}>{title}</Link>)}
        {sectionKeys.filter(key => rights[key]).map(key =>
          <Link key={key} href={"/dashboard/" + key}>{sections[key]}</Link>)}
      </nav>
      <div className="account">
        <div><b>{fullName}</b>{fullName !== roles[session.role] && <p>{roles[session.role]}</p>}</div>
        <SessionControls terminal={session.isTerminalMode ? shop.terminalCode : undefined} />
      </div>
    </aside>
    <main className="workspace">{children}</main>
  </div>;
}
