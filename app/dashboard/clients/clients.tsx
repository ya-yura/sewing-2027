"use client";

import { useState } from "react";
import { Company } from "@/components/company";
import { Form } from "@/components/form";
import { DataTable, type Choice } from "@/components/data-table";

type Client = Choice & { inn: string | null; contactName: string | null; contactPhone: string | null };

export function Clients({ rows }: { rows: Client[] }) {
  const [selected, select] = useState<Client | "new" | null>(rows.length ? null : "new");
  const row = selected === "new" ? null : selected;
  return <div className="stack">
    <header className="bar"><h1>Заказчики</h1><button className="action" onClick={() => select("new")}>Добавить заказчика</button></header>
    {selected && <section className="sheet stack" key={row?.id ?? "new"}>
      <div className="bar"><h2>{row ? "Карточка заказчика" : "Новый заказчик"}</h2>
        <button className="text-link" onClick={() => select(null)}>Закрыть</button></div>
      <Form url="/api/clients" submit="Сохранить заказчика">
        {row && <input type="hidden" name="id" value={row.id} />}
        <Company client initial={row ? { inn: row.inn ?? "", name: row.name } : undefined} />
        <div className="fields">
          <label>Контактное лицо<input name="contactName" maxLength={120} defaultValue={row?.contactName ?? ""} /></label>
          <label>Телефон<input name="contactPhone" type="tel" maxLength={32} placeholder="+7 999 123-45-67" defaultValue={row?.contactPhone ?? ""} /></label>
        </div>
      </Form>
      {row && <Form url="/api/clients" submit="Удалить заказчика" confirmDelete={"Удалить «" + row.name + "»?"}>
        <input type="hidden" name="id" value={row.id} />
      </Form>}
    </section>}
    <section className="sheet">
      <DataTable data={rows} columns={[
        ["Заказчик", item => <button className="text-link" onClick={() => { select(item); window.scrollTo(0, 0); }}>{item.name}</button>],
        ["ИНН", item => item.inn || "—"], ["Контактное лицо", item => item.contactName || "—"],
        ["Телефон", item => item.contactPhone || "—"],
      ]} />
    </section>
  </div>;
}
