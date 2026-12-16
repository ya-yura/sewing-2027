import { Download, UserPlus } from "lucide-react";
import { owner } from "@/lib/auth/session";
import { roles } from "@/lib/auth/rbac";
import { staff } from "@/lib/auth/rbac";
import { Credentials, Form } from "@/components/form";
import type { UserRole } from "@/generated/prisma/enums";

type Employee = { id: string; fullName: string; employeeNumber: string | null; role: UserRole; isActive: boolean };

function Editor({ person }: { person?: Employee }) {
  return <Form url="/api/employees" submit={person ? "Сохранить изменения" : "Добавить сотрудника"}>
    {person && <input type="hidden" name="id" value={person.id} />}
    <div className="fields">
      <label>Имя или ФИО<input name="fullName" maxLength={120} required defaultValue={person?.fullName} /></label>
      <label>Табельный номер<input name="employeeNumber" maxLength={24} required defaultValue={person?.employeeNumber ?? ""} /></label>
      <label>Роль<select name="role" defaultValue={person?.role ?? "SEAMSTRESS"}>
        {Object.entries(roles).filter(([role]) => role !== "OWNER").map(([role, label]) =>
          <option value={role} key={role}>{label}</option>)}
      </select></label>
      <label>{person ? "Новый ПИН" : "ПИН"}<input name="pin" inputMode="numeric" pattern="[0-9]{4}" type="password"
        autoComplete="new-password" maxLength={4} required={!person} placeholder={person ? "Без изменений" : "4 цифры"} /></label>
    </div>
    <label className="check"><input name="isActive" type="checkbox" defaultChecked={person?.isActive ?? true} />Активный сотрудник</label>
    {person && <small>При смене ПИН, роли или отключении старый бейдж перестанет работать. Распечатайте новый.</small>}
  </Form>;
}

export default async function Employees() {
  const { db, plan } = await owner();
  const people = await db.user.findMany({ where: staff, orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, employeeNumber: true, role: true, isActive: true, email: true, pinLookup: true } });
  const active = people.filter(person => person.isActive).length;
  return <div className="stack">
    <header className="bar">
      <div><p className="eyebrow">{plan.tier} · Активны {active} из {plan.employees}</p><h1>Сотрудники</h1></div>
      {active > 0 && <a className="secondary" href="/api/employees/badges" download><Download size={18} />Бейджи в PDF</a>}
    </header>
    <details className="sheet editor" open={!people.length}>
      <summary><UserPlus size={20} />Новый сотрудник</summary>
      <Editor />
    </details>
    <section className="sheet">
      {!people.length && <p>Добавьте первого сотрудника, чтобы напечатать бейджи для входа.</p>}
      {people.map(person => <details className="editor person" key={person.id}>
        <summary>
          <div className="grow"><b>{person.fullName}</b><small>№ {person.employeeNumber} · {roles[person.role]}</small></div>
          <span className={person.isActive ? "status" : "muted-status"}>{person.isActive ? "Активен" : "Отключён"}</span>
        </summary>
        <div className="stack">
          {!person.pinLookup && <p className="problem">Для входа по ПИН задайте четыре цифры.</p>}
          <Editor person={person} />
          {person.role !== "SEAMSTRESS" && <details className="editor">
            <summary>Доступ по почте</summary>
            <Form url="/api/employees/access" submit="Задать доступ">
              <input type="hidden" name="id" value={person.id} />
              <Credentials email={person.email ?? ""} />
            </Form>
          </details>}
          <Form url="/api/employees" submit="Удалить сотрудника" confirmDelete={"Удалить сотрудника «" + person.fullName + "»?"}>
            <input type="hidden" name="id" value={person.id} />
          </Form>
        </div>
      </details>)}
    </section>
  </div>;
}
