import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Form } from "@/components/form";
import { workspace } from "@/lib/auth/session";
import { units } from "@/lib/production-input";
import { History } from "../tables";

export default async function RollPage({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await workspace("warehouse");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const roll = await db.fabricRoll.findUnique({
    where: { id }, include: {
      client: { select: { name: true } }, m15Receipt: true,
      movements: {
        select: { movementType: true, qty: true, createdAt: true, createdBy: { select: { fullName: true } },
          order: { select: { orderNumber: true } }, notes: true, photoUrl: true, id: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      },
    },
  });
  if (!roll) notFound();
  const available = roll.qtyRemaining.gt("0");
  const orders = available ? await db.order.findMany({
    where: { clientId: roll.clientId }, select: { id: true, orderNumber: true }, orderBy: { orderNumber: "asc" },
  }) : [];
  const unit = units[roll.unit];
  const receipt = roll.m15Receipt;
  const movementFields = (type: "RETURN_CLIENT" | "CUT") => <>
    <input type="hidden" name="fabricRollId" value={roll.id} />
    <input type="hidden" name="movementType" value={type} />
    <label>Количество, {unit}<input name="qty" inputMode="decimal" required placeholder={"До " + roll.qtyRemaining.toFixed(3)}
      defaultValue={type === "RETURN_CLIENT" ? roll.qtyRemaining.toFixed(3) : ""} /></label>
    <label>Примечание<input name="notes" maxLength={500} /></label>
  </>;
  return <div className="stack">
    <Link className="text-link self-start" href="/dashboard/warehouse">← Склад тканей</Link>
    <header className="bar">
      <div><p className="eyebrow">Рулон № {id.slice(0, 8)} · {roll.client.name}</p><h1>{roll.materialName}</h1></div>
      <a className="secondary" target="_blank" rel="noopener" href={"/api/warehouse/labels?id=" + id}>Ярлык в PDF</a>
    </header>
    <section className="sheet stack">
      <div className="bar"><div><b>{roll.color} · Партия {roll.lotNumber ?? "—"}</b>
        <small>Рабочая ширина {roll.widthCm ? roll.widthCm.toFixed(2) + " см" : "—"}</small></div>
        <div><small>Остаток</small><strong className="metric">{roll.qtyRemaining.toFixed(3)} {unit}</strong></div></div>
      <p>По документу {roll.qtyDoc.toFixed(3)} {unit} · Промер {roll.qtyFact.toFixed(3)} {unit} · Расхождение {roll.qtyFact.minus(roll.qtyDoc).toFixed(3)} {unit}</p>
      <div><Link className="text-link" href={"/dashboard/warehouse?receipt=" + receipt.id}>
        М-15 № {receipt.docNumber} от {receipt.docDate.toLocaleDateString("ru-RU", { timeZone: "UTC" })}</Link>
        <small>Договор подряда · {receipt.contractRef || "—"}</small></div>
    </section>
    {available && <div className="tiles items-start">
      <details className="sheet editor"><summary>Списать на заказ</summary>
        {orders.length ? <Form url="/api/warehouse/movements" submit="Списать на раскрой">
          <label>Заказ · {roll.client.name}<select name="orderId" required defaultValue=""><option value="">Выберите заказ</option>
            {orders.map(order => <option key={order.id} value={order.id}>{order.orderNumber}</option>)}</select></label>
          {movementFields("CUT")}
        </Form> : <p>У этого заказчика пока нет заказов.</p>}
      </details>
      <details className="sheet editor"><summary>Вернуть заказчику</summary>
        <Form url="/api/warehouse/movements" submit="Зарегистрировать возврат">
          <p>Получатель · {roll.client.name}</p>{movementFields("RETURN_CLIENT")}
        </Form>
      </details>
    </div>}
    <section className="sheet stack"><h2>История движений</h2>
      <History rows={roll.movements.map(m => ({
        date: m.createdAt.toLocaleString("ru-RU", { timeZone: "Europe/Moscow" }), type: m.movementType,
        quantity: m.qty.toFixed(3) + " " + unit, user: m.createdBy.fullName, order: m.order?.orderNumber, notes: m.notes,
        defectId: m.movementType === "DEFECT" && m.photoUrl ? m.id : undefined,
      }))} />
    </section>
  </div>;
}
