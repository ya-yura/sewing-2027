import Link from "next/link";
import { ArrowLeft, Download } from "lucide-react";
import { Brand } from "@/components/brand";
import { current } from "@/lib/auth/session";
import { guide } from "@/lib/guide";
import { Handbook } from "./handbook";

export const metadata = { title: "Справка · ШвейПоток" };

export default async function Help({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  const { topic } = await searchParams;
  const role = (await current())?.session.role;
  const selected = guide.find(t => t.id === topic);
  const terminal = role === "SEAMSTRESS";
  return <main className="workspace stack">
    <header className="bar print:hidden">
      <Brand />
      <Link className="text-link tools" href={terminal ? "/terminal/work" : role ? "/dashboard" : "/login"}>
        <ArrowLeft size={17} />{terminal ? "К сканеру" : role ? "В кабинет" : "Войти"}
      </Link>
    </header>
    <div className="bar mt-4 print:hidden">
      <h1>Справка по работе в цехе</h1>
      <a className="secondary" href="/help/manual" download><Download size={18} />Руководство в PDF</a>
    </div>
    <Handbook key={selected?.id} initial={selected?.id}
      role={selected?.id === "customer" ? "CLIENT" : selected && role && !selected.for.includes(role) ? undefined : role} />
  </main>;
}
