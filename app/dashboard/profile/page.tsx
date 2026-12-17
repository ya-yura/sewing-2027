import { owner } from "@/lib/auth/session";
import { Company } from "@/components/company";
import { Credentials, Form } from "@/components/form";

export default async function Profile() {
  const { shop, plan, db, session } = await owner();
  const account = await db.user.findUniqueOrThrow({ where: { id: session.userId }, select: { email: true } });
  const { name, inn, kpp, legalAddress, hideContractPrice, terminalCode } = shop;
  const link = new URL("/terminal?code=" + terminalCode + "&shared=1", process.env.APP_URL).href;
  return <div className="stack">
    <h1>Профиль цеха</h1>
    <div className="tiles">
      <section className="sheet stack"><h2>Общий планшет</h2>
        <strong className="metric">{terminalCode}</strong>
        <a className="text-link break-all" href={link}>{link}</a>
      </section>
      <section className="sheet stack"><h2>Тариф {plan.tier}</h2>
        {shop.subscriptionUntil && <p>{plan.tier !== shop.planTier ? "Подписка закончилась" : "Действует до"} {shop.subscriptionUntil.toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow" })}</p>}
        <p>До {plan.employees} активных сотрудников</p>
        <p>КИЗ и портал Telegram {plan.kiz ? "включены в тариф" : "доступны с PRO"}</p>
      </section>
    </div>
    <section className="sheet stack">
      <h2>Реквизиты и доступ</h2>
      {!inn && <p className="problem">Заполните реквизиты организации перед оформлением документов.</p>}
      <Form url="/api/profile" submit="Сохранить изменения">
        <Company initial={{ name, inn, kpp, legalAddress }} />
        <label className="check"><input type="checkbox" name="hideContractPrice" defaultChecked={hideContractPrice} />
          Скрыть от технолога договорную цену за единицу</label>
      </Form>
    </section>
    <section className="sheet stack" id="account">
      <h2>Вход владельца</h2>
      <p>Укажите почту для входа и новый пароль. После сохранения потребуется войти заново на всех устройствах.</p>
      <Form url="/api/profile/account" submit="Обновить доступ" destination="/login">
        <label>Текущий пароль<input type="password" autoComplete="current-password" name="currentPassword" required /></label>
        <Credentials email={account.email ?? ""} />
        <label>Повторите новый пароль<input type="password" autoComplete="new-password" name="repeat" required /></label>
      </Form>
    </section>
  </div>;
}
