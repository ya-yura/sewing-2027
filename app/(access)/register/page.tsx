import Link from "next/link";
import { redirect } from "next/navigation";
import { Credentials, Form } from "@/components/form";
import { Company } from "@/components/company";

export const dynamic = "force-dynamic";

export default function Register() {
  if (process.env.REGISTRATION_CLOSED === "1") redirect("/login");
  return <>
    <div><p className="eyebrow">14 дней на тарифе PRO</p><h1>Регистрация цеха</h1></div>
    <Form url="/api/auth/register" submit="Создать цех" destination="/dashboard">
      <Credentials />
      <Company />
      <details className="terms">
        <summary>Согласие на обработку данных</summary>
        <p>Разрешаю сервису «ШвейПоток» собирать, хранить и использовать мою электронную почту, IP-адрес
          и сведения о входах для создания кабинета, защиты доступа и подтверждения согласия. Согласие
          действует до отзыва через обращение к оператору сервиса.</p>
      </details>
      <label className="check"><input name="consent" type="checkbox" required />Даю согласие на обработку моих персональных данных</label>
      <details className="terms">
        <summary>Публичная оферта и поручение</summary>
        <p>Сервис «ШвейПоток» предоставляет организации доступ к учёту производства. Первые 14 дней действует
          тариф PRO, далее без оплаты действуют ограничения START. Акцепт происходит при регистрации.</p>
        <p>Организация поручает сервису собирать, записывать, хранить, уточнять, использовать и удалять
          имена, табельные номера, роли, почту и сведения о работе сотрудников для управления доступом и
          учёта производства. Организация обеспечивает законные основания передачи данных.</p>
        <p>Исполнитель обеспечивает конфиденциальность, защиту и хранение данных в РФ, по запросу подтверждает
          исполнение обязанностей, сообщает организации об инцидентах и по окончании поручения удаляет данные
          при отсутствии иных законных оснований для хранения.</p>
      </details>
      <label className="check"><input name="offer" type="checkbox" required />Принимаю публичную оферту с поручением на обработку персональных данных по ч. 3 ст. 6 152-ФЗ</label>
    </Form>
    <Link className="text-link" href="/login">Уже есть кабинет</Link>
  </>;
}
