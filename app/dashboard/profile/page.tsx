import { owner } from "@/lib/auth/session";
import { Company } from "@/components/company";
import { Form } from "@/components/form";

export default async function Profile() {
  const { shop, plan } = await owner();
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
      <Form url="/api/profile" submit="Сохранить изменения">
        <Company initial={{ name, inn, kpp, legalAddress }} />
        <label className="check"><input type="checkbox" name="hideContractPrice" defaultChecked={hideContractPrice} />
          Скрыть от технолога договорную цену за единицу</label>
      </Form>
    </section>
  </div>;
}
